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
  changeMinor,
  formatMinor,
  invoiceTotals,
  lineTotalMinor,
  parseAmount,
  rateMinor,
  sumMinor,
  type AmountResult,
  type InvoiceLine,
  type InvoiceRules,
  type InvoiceTotals,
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
 * The canonical amount as it appears inside an isolated left-to-right run.
 *
 * Decided once, here, because the currency and the digits kept swapping sides. The string is
 * «ج.م 120.00»: currency first, then the digits, with a no-break space between them. Inside a
 * left-to-right run that places the currency on the left and the digits on the right, so a reader
 * going right to left meets the number first and the currency after it — «120.00 ج.م», which is how
 * an amount is read in Arabic — and a column of amounts lines up on the right edge of its digits.
 *
 * The currency sits inside the same run as the digits, so no isolation boundary can ever fall
 * between a figure and its unit. Every amount on a screen or on paper is produced by this function
 * or by <Money>, which calls it; a second implementation is how the receipt came to print
 * "1234.00 ج.م" while the screen showed "1,234.00 ج.م".
 */
export function amountRun(minor: number | null | undefined, style = 'LATIN'): string {
  const text = fmtEGP(minor);                       // "1,234.00 ج.م"
  const [digits, currency] = text.split(' ');
  const shown = style === 'ARABIC_INDIC'
    ? digits.replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)])
    : digits;
  return `${currency ?? 'ج.م'} ${shown}`;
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

/**
 * An amount as paper reads it: the digits first, then the currency — «95.00 ج.م».
 *
 * A printed line is drawn left to right by the PDF layer, so it needs the digits and the unit as one
 * string in reading order, not the isolated run a screen uses. The digits still come from here, so
 * paper and screen cannot disagree about a figure; only the order of the two halves differs, and that
 * is a layout decision, not a second formatter.
 */
export function moneyText(minor: number | null | undefined, style = 'LATIN'): string {
  const text = fmtEGP(minor);                       // "1,234.00 ج.م"
  const [digits, currency] = text.split(' ');
  const shown = style === 'ARABIC_INDIC'
    ? digits.replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)])
    : digits;
  return `${shown} ${currency ?? 'ج.م'}`;
}
