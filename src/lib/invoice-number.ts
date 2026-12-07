/**
 * Invoice numbering.
 *
 * The old code used `count(clinic invoices) + 1`, so deleting an invoice made
 * the next one reuse a number that already existed (and the unique index then
 * rejected the insert). Numbers now come from a per-clinic counter that only
 * moves forward: deletes never reuse a number, and concurrent creates are
 * serialised by the counter row.
 */
import type { Prisma } from '@prisma/client';

export const INVOICE_NUMBER_PREFIX = 'INV';

export function formatInvoiceNumber(year: number, sequence: number): string {
  return `${INVOICE_NUMBER_PREFIX}-${year}-${String(sequence).padStart(4, '0')}`;
}

/** The minimum surface of the Prisma transaction client this helper needs. */
export interface InvoiceCounterStore {
  invoiceCounter: {
    upsert(args: {
      where: { clinicId: string };
      create: { clinicId: string; lastNumber: number };
      update: { lastNumber: { increment: number } };
      select: { lastNumber: true };
    }): Promise<{ lastNumber: number }>;
  };
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';
}

/**
 * Reserve the next invoice number for a clinic.
 *
 * `upsert` increments atomically; two first-ever invoices can still race on
 * the insert, which the retry covers (the second attempt takes the update path).
 */
export async function nextInvoiceNumber(
  tx: InvoiceCounterStore | Prisma.TransactionClient,
  clinicId: string,
  year: number = new Date().getFullYear(),
): Promise<string> {
  const store = tx as InvoiceCounterStore;
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const row = await store.invoiceCounter.upsert({
        where: { clinicId },
        create: { clinicId, lastNumber: 1 },
        update: { lastNumber: { increment: 1 } },
        select: { lastNumber: true },
      });
      return formatInvoiceNumber(year, row.lastNumber);
    } catch (error) {
      lastError = error;
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw lastError;
}
