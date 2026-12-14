/**
 * Money on screen and in the API.
 *
 * Every amount in this codebase is an integer number of piastres. The only
 * places a decimal point exists are parsing what a person types and formatting
 * what a screen shows. The arithmetic itself lives in `money-units.ts`.
 */
export {
  CURRENCY,
  MINOR_PER_UNIT,
  balanceMinor,
  changeMinor,
  formatMinor,
  invoiceTotals,
  lineTotalMinor,
  parseAmount,
  paymentState,
  rateMinor,
  sumMinor,
  type AmountResult,
  type InvoiceLine,
  type InvoiceRules,
  type InvoiceTotals,
  type PaymentState,
} from './money-units';

import { formatMinor, parseAmount, type AmountResult } from './money-units';

/**
 * "1,234.50 ج.م" — Western digits, two decimals, always.
 *
 * The space before the currency is a no-break space: an amount and its currency
 * are one unit, and a figure that breaks across two lines reads as two figures.
 * Fixing it in the string means every call site inherits it, instead of each
 * screen remembering to wrap the amount.
 */
export function fmtEGP(minor: number | null | undefined): string {
  return formatMinor(Math.round(Number(minor) || 0)).replace(' EGP', '\u00a0ج.م');
}

/**
 * A cash difference as the word for its direction plus the amount: a drawer
 * that came up short says عجز, one that came up over says زيادة, and a drawer
 * that matched says مطابق. A bare number would leave the reader to guess which
 * way the money went.
 */
export function fmtDrawerDiff(minor: number | null | undefined): string {
  const v = Math.round(Number(minor) || 0);
  if (!v) return 'مطابق';
  return `${v < 0 ? 'عجز' : 'زيادة'} ${fmtEGP(Math.abs(v))}`;
}

/**
 * Read an amount a person typed into a field: "1200", "1,200.50", "١٢٠٠٫٥".
 * Returns piastres, or the Arabic error to show next to the field.
 */
export function readAmount(input: unknown): AmountResult {
  return parseAmount(input);
}

/**
 * Invoice numbers are issued per clinic from a monotonic counter, so the
 * number is formatted in `@/lib/invoice-number` where the sequence lives.
 * Re-exported here because the invoice UI imports it from money.
 */
export { formatInvoiceNumber as invoiceNumber } from './invoice-number';
