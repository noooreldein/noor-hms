import { addDaysToDateKey, dateKeyInZone, zonedWallClockToUtc } from './time';
/**
 * Whether an invoice is paid, in one place.
 *
 * Two kinds of money can settle an invoice: the patient's payments and the share
 * a company or insurer has actually sent. Counting only the patient's left an
 * invoice reading PARTIAL after it was settled in full, and every screen that
 * decided «is this paid» for itself would have drifted from the others within a
 * month. So the rule lives here and the invoice list, the reports and the payer
 * statement all call it.
 */
export type InvoiceStatusValue = 'PAID' | 'PARTIAL' | 'UNPAID';

export interface InvoiceCoverage {
  totalMinor: number;
  paidMinor: number;
  payerPaidMinor?: number | null;
}

/** Money that has actually arrived against this invoice, from either side. */
export function coveredMinor(invoice: InvoiceCoverage): number {
  return invoice.paidMinor + (invoice.payerPaidMinor ?? 0);
}

/** What is still owed on this invoice by anyone. */
export function outstandingOf(invoice: InvoiceCoverage): number {
  return Math.max(0, invoice.totalMinor - coveredMinor(invoice));
}

/**
 * A set of invoices, as one number a desk can act on: how much is still owed, and how many of
 * them still owe something.
 *
 * One function, because the appointments list, the billing summary and the patient file all ask
 * this question and three implementations of "what is left" is how two screens start disagreeing
 * about the same bill. An overpaid invoice contributes nothing rather than a negative: a credit
 * on one visit does not cancel what another patient owes.
 */
export function sumOutstanding(invoices: InvoiceCoverage[]): { owedMinor: number; owingCount: number } {
  let owedMinor = 0;
  let owingCount = 0;
  for (const invoice of invoices) {
    const owed = outstandingOf(invoice);
    if (owed > 0) { owedMinor += owed; owingCount += 1; }
  }
  return { owedMinor, owingCount };
}

/** The date an invoice falls due: the end of the issue day plus the clinic's
 * payment term, in the clinic's own calendar. 0 means due at the end of the day
 * it was issued, so a bill raised this morning is not late this morning. */
export function dueDateFor(issuedAt: Date, termDays: number, timeZone: string): Date {
  const key = addDaysToDateKey(dateKeyInZone(issuedAt, timeZone), Math.max(0, Math.round(termDays) || 0));
  return zonedWallClockToUtc(key, 23 * 60 + 59, timeZone);
}

/** Late means: something is still owed and the due date has passed. Nothing
 * else in the product may decide this on its own, so red keeps meaning one
 * thing — this is the only function that answers «is it late». */
export function isOverdue(invoice: InvoiceCoverage & { dueAt?: Date | string | null }, now: Date = new Date()): boolean {
  if (!invoice.dueAt) return false;
  if (outstandingOf(invoice) <= 0) return false;
  const due = invoice.dueAt instanceof Date ? invoice.dueAt : new Date(invoice.dueAt);
  return due.getTime() < now.getTime();
}

export function statusOf(invoice: InvoiceCoverage): InvoiceStatusValue {
  const covered = coveredMinor(invoice);
  if (covered >= invoice.totalMinor) return 'PAID';
  return covered > 0 ? 'PARTIAL' : 'UNPAID';
}

/**
 * Which verb removing an invoice needs.
 *
 * `delete` is right only for an invoice that was never reported and never took
 * money: it disappears and its number stays spent, because numbers are never
 * reused. Once an invoice has been reported to the tax authority its serial is
 * part of a sequence the authority holds, so removing it would break that
 * match — it has to be voided or credited instead, and the row stays. Nothing
 * in this product reports to an authority yet, so `reportedAt` is always absent
 * today; the branch exists so the two meanings never collapse into one delete.
 */
export type InvoiceRemoval = 'delete' | 'void' | 'none';

export function invoiceRemoval(invoice: {
  voidedAt?: Date | string | null;
  reportedAt?: Date | string | null;
  totalMinor: number;
  paidMinor: number;
  payerPaidMinor?: number;
}): InvoiceRemoval {
  if (invoice.voidedAt) return 'none';
  if (invoice.reportedAt) return 'void';
  const covered = Math.round(Number(invoice.paidMinor) || 0) + Math.round(Number(invoice.payerPaidMinor) || 0);
  if (covered > 0) return 'none';
  return 'delete';
}

/**
 * What a cancelled visit did to its invoice.
 *
 * A cancellation is not a money state, so it never becomes an InvoiceStatus: `statusOf`
 * above keeps answering «is this paid» from the money alone. These helpers answer the
 * other question — «what does the desk still have to decide about this invoice» — and
 * every screen asks them rather than testing a timestamp on its own.
 */
export type ResolutionKindValue = 'VOID' | 'CREDIT_NOTE';

export interface ResolutionCoverage {
  visitCancelledAt?: Date | string | null;
  resolutionKind?: string | null;
  creditedMinor?: number | null;
  paidMinor?: number | null;
  payerPaidMinor?: number | null;
}

/** The visit was called off and nobody has decided what happens to the money. */
export function needsResolution(invoice: ResolutionCoverage): boolean {
  return !!invoice.visitCancelledAt && !invoice.resolutionKind;
}

/** Money a cashier should chase: the visit happened and the invoice is not resolved away. */
export function isChaseable(invoice: ResolutionCoverage): boolean {
  return !invoice.visitCancelledAt;
}

/** The label a row shows instead of its money status, or null when it has none. */
export function resolutionLabel(invoice: ResolutionCoverage): string | null {
  if (!invoice.visitCancelledAt) return null;
  if (invoice.resolutionKind === 'VOID') return 'ملغية — الزيارة اتلغت';
  if (invoice.resolutionKind === 'CREDIT_NOTE') {
    const received = (invoice.paidMinor ?? 0) + (invoice.payerPaidMinor ?? 0);
    // the note exists and covers everything that was taken: nothing is owed and nothing is
    // left to issue, which is a different fact from «a note is still owed»
    if (received > 0 && (invoice.creditedMinor ?? 0) >= received) return 'مسددة بإشعار دائن';
    return 'محتاج إشعار دائن';
  }
  return 'الزيارة اتلغت — محتاجة قرار';
}
