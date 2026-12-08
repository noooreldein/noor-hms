/**
 * Invoice and receipt numbering.
 *
 * The old code used `count(clinic invoices) + 1`, so deleting an invoice made
 * the next one reuse a number that already existed (and the unique index then
 * rejected the insert). Numbers now come from a per-clinic counter that only
 * moves forward: deletes never reuse a number, and concurrent creates are
 * serialised by the counter row.
 *
 * The counter row is updated inside the same transaction that inserts the
 * document, so a rollback gives the number back and the sequence stays
 * gap-free: no number is ever skipped, and no two documents share one.
 */
import type { Prisma } from '@prisma/client';

export const INVOICE_NUMBER_PREFIX = 'INV';
export const RECEIPT_NUMBER_PREFIX = 'RCP';

export function formatInvoiceNumber(year: number, sequence: number): string {
  return `${INVOICE_NUMBER_PREFIX}-${year}-${String(sequence).padStart(4, '0')}`;
}

export function formatReceiptNumber(year: number, sequence: number): string {
  return `${RECEIPT_NUMBER_PREFIX}-${year}-${String(sequence).padStart(4, '0')}`;
}

/** The minimum surface of a counter table this helper needs. */
export interface CounterStore {
  upsert(args: {
    where: { clinicId: string };
    create: { clinicId: string; lastNumber: number };
    update: { lastNumber: { increment: number } };
    select: { lastNumber: true };
  }): Promise<{ lastNumber: number }>;
}

export interface InvoiceCounterStore {
  invoiceCounter: CounterStore;
}

export interface ReceiptCounterStore {
  receiptCounter: CounterStore;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';
}

/**
 * Reserve the next number for a clinic from one counter table.
 *
 * `upsert` increments atomically; two first-ever documents can still race on
 * the insert, which the retry covers (the second attempt takes the update path).
 */
async function reserve(
  tx: unknown,
  model: 'invoiceCounter' | 'receiptCounter',
  clinicId: string,
  format: (year: number, sequence: number) => string,
  year: number,
): Promise<string> {
  const store = (tx as Record<string, CounterStore | undefined>)[model];
  if (!store) throw new Error(`counter store ${model} is not available on this transaction client`);
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const row = await store.upsert({
        where: { clinicId },
        create: { clinicId, lastNumber: 1 },
        update: { lastNumber: { increment: 1 } },
        select: { lastNumber: true },
      });
      return format(year, row.lastNumber);
    } catch (error) {
      lastError = error;
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw lastError;
}

/** Reserve the next invoice number for a clinic: INV-2026-0007. */
export async function nextInvoiceNumber(
  tx: InvoiceCounterStore | Prisma.TransactionClient,
  clinicId: string,
  year: number = new Date().getFullYear(),
): Promise<string> {
  return reserve(tx, 'invoiceCounter', clinicId, formatInvoiceNumber, year);
}

/** Reserve the next receipt number for a clinic: RCP-2026-0012. */
export async function nextReceiptNumber(
  tx: ReceiptCounterStore | Prisma.TransactionClient,
  clinicId: string,
  year: number = new Date().getFullYear(),
): Promise<string> {
  return reserve(tx, 'receiptCounter', clinicId, formatReceiptNumber, year);
}
