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

export function statusOf(invoice: InvoiceCoverage): InvoiceStatusValue {
  const covered = coveredMinor(invoice);
  if (covered >= invoice.totalMinor) return 'PAID';
  return covered > 0 ? 'PARTIAL' : 'UNPAID';
}
