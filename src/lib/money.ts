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

/** "1,234.50 ج.م" — Western digits, two decimals, always. */
export function fmtEGP(minor: number | null | undefined): string {
  return formatMinor(Math.round(Number(minor) || 0)).replace(' EGP', ' ج.م');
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
