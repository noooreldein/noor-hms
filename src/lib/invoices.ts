/**
 * Reading and writing an invoice in one place.
 *
 * The lines, the totals and the cached paid amount always travel together, so
 * every screen and the printed PDF see the same numbers. Writing goes through
 * `invoiceTotals` (money-units.ts) and never re-implements the arithmetic.
 */
import type { Prisma } from '@prisma/client';
import { invoiceTotals, type InvoiceRules } from './money-units';
import { minorFromBody } from './api';
import { outstandingOf } from './invoice-status';

export const invoiceInclude = {
  lines: { orderBy: { position: 'asc' } },
  patient: { select: { id: true, name: true, phone: true } },
  doctor: { select: { id: true, name: true } },
  payer: { select: { id: true, name: true, kind: true, coverageBp: true } },
} satisfies Prisma.InvoiceInclude;

export type InvoiceWithRelations = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;

export interface InvoiceLinePayload {
  description: string;
  qty: number;
  unitMinor: number;
  lineTotalMinor: number;
  position: number;
}

export interface ParsedInvoiceBody {
  lines: InvoiceLinePayload[];
  rules: InvoiceRules;
  totals: ReturnType<typeof invoiceTotals>;
}

export type ParseLinesResult =
  | { ok: true; value: ParsedInvoiceBody }
  | { ok: false; error: string };

const asInt = (value: unknown, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};

/**
 * Turn the request body into printable lines plus the totals they imply.
 *
 * Accepts `lines: [{ description, qty, unitMinor }]` and the older
 * `items: [{ desc, qty, price }]` shape, because a stale tab or a script may
 * still send the old one and losing a line silently would change the money.
 */
export function parseInvoiceBody(body: unknown): ParseLinesResult {
  const record = (body ?? {}) as Record<string, unknown>;
  const raw = (Array.isArray(record.lines) ? record.lines : Array.isArray(record.items) ? record.items : []) as Record<string, unknown>[];
  if (!raw.length) return { ok: false, error: 'أضف بنداً واحداً على الأقل' };

  const lines: InvoiceLinePayload[] = [];
  for (const [index, item] of raw.entries()) {
    const description = String(item.description ?? item.desc ?? '').trim();
    if (!description) return { ok: false, error: 'كل بند يحتاج وصفاً' };
    const qty = asInt(item.qty, 1);
    if (qty < 0) return { ok: false, error: 'الكمية ما تنفعش تكون سالبة' };
    const money = minorFromBody(item, 'unitMinor', 'price');
    if (!money.ok) return { ok: false, error: `${description}: ${money.error}` };
    lines.push({
      description,
      qty,
      unitMinor: money.minor,
      lineTotalMinor: Math.round(money.minor * qty),
      position: index,
    });
  }

  const rules: InvoiceRules = {};
  const taxBp = asInt(record.taxBp, 0);
  if (taxBp < 0 || taxBp > 10000) return { ok: false, error: 'نسبة الضريبة لازم تكون بين 0 و 100٪' };
  if (taxBp > 0) rules.taxBp = taxBp;

  const discountBp = asInt(record.discountBp, 0);
  if (discountBp < 0 || discountBp > 10000) return { ok: false, error: 'نسبة الخصم لازم تكون بين 0 و 100٪' };

  const discount = minorFromBody(record, 'discountMinor', 'discount');
  if (!discount.ok) return { ok: false, error: discount.error };
  if (discount.minor > 0) rules.discountMinor = discount.minor;
  else if (discountBp > 0) rules.discountBp = discountBp;

  const totals = invoiceTotals(lines.map(l => ({ unitMinor: l.unitMinor, qty: l.qty })), rules);
  return { ok: true, value: { lines, rules, totals } };
}

/** The invoice as the API and the screens speak it: piastres, lines, balance. */
export function serializeInvoice(invoice: InvoiceWithRelations) {
  return {
    id: invoice.id,
    number: invoice.number,
    status: invoice.status,
    // a bill a company owes part of says so on the invoice, with the split that
    // applied the day it was raised
    payerId: invoice.payerId,
    payer: invoice.payer?.name ?? null,
    payerShareMinor: invoice.payerShareMinor,
    patientShareMinor: invoice.patientShareMinor,
    // what the payer has actually settled, so a PAID invoice can explain itself
    payerPaidMinor: invoice.payerPaidMinor,
    patientId: invoice.patientId,
    patient: invoice.patient?.name ?? '',
    patientPhone: invoice.patient?.phone ?? null,
    doctorId: invoice.doctorId,
    doctor: invoice.doctor?.name ?? null,
    lines: invoice.lines.map(l => ({
      id: l.id,
      description: l.description,
      qty: l.qty,
      unitMinor: l.unitMinor,
      lineTotalMinor: l.lineTotalMinor,
    })),
    subtotalMinor: invoice.subtotalMinor,
    discountMinor: invoice.discountMinor,
    discountBp: invoice.discountBp,
    taxMinor: invoice.taxMinor,
    taxBp: invoice.taxBp,
    totalMinor: invoice.totalMinor,
    paidMinor: invoice.paidMinor,
    // what is still owed by anyone: the patient's share plus a payer's share are
    // both money against the invoice, so a row cannot say PAID and show a balance
    balanceMinor: outstandingOf(invoice),
    issuedAt: invoice.issuedAt,
    dueAt: invoice.dueAt,
    // the visit this billed was called off after the invoice was raised; the money is
    // untouched and the resolution is a decision the desk still owes
    visitCancelledAt: invoice.visitCancelledAt ?? null,
    creditedMinor: invoice.creditedMinor ?? 0,
    resolutionKind: invoice.resolutionKind ?? null,
    resolvedAt: invoice.resolvedAt ?? null,
    resolutionNote: invoice.resolutionNote ?? null,
  };
}
