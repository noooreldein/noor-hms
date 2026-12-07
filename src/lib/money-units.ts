/**
 * Money as whole minor units (piastres), never as a float.
 *
 * A float total drifts: 0.1 + 0.2 is not 0.3, and a total that is one piastre
 * off is a real complaint at the desk. Everything here works on integers, and
 * the only place a decimal point exists is parsing input and formatting output.
 */
import { foldArabicDigits } from './national-id';

export const CURRENCY = 'EGP';
export const MINOR_PER_UNIT = 100;

export type AmountResult = { ok: true; minor: number } | { ok: false; error: string };

/**
 * Parse what a person types: "1200", "1,200.5", "١٢٠٠", " 1200.50 ".
 * More than two decimals is refused instead of silently rounded.
 */
export function parseAmount(input: unknown): AmountResult {
  const raw = foldArabicDigits(String(input ?? '')).replace(/[\s,_٬]/g, '').trim();
  if (!raw) return { ok: false, error: 'المبلغ مطلوب' };
  if (!/^-?\d*(\.\d*)?$/.test(raw)) return { ok: false, error: 'المبلغ أرقام فقط' };
  if (raw.startsWith('-')) return { ok: false, error: 'المبلغ ما ينفعش يكون سالب' };
  const [whole, fraction = ''] = raw.split('.');
  if (fraction.length > 2) return { ok: false, error: 'أقصى حاجة منزلتين عشريتين' };
  if (whole.length > 12) return { ok: false, error: 'المبلغ كبير جداً' };
  const minor = Number(whole || '0') * MINOR_PER_UNIT + Number(fraction.padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(minor)) return { ok: false, error: 'المبلغ كبير جداً' };
  return { ok: true, minor };
}

/** "1234.5" -> "1,234.50" */
export function formatMinor(minor: number, currency: string = CURRENCY): string {
  const value = Math.round(Number(minor) || 0);
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const whole = Math.floor(abs / MINOR_PER_UNIT).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = String(abs % MINOR_PER_UNIT).padStart(2, '0');
  return `${sign}${whole}.${fraction} ${currency}`;
}

export function sumMinor(values: number[]): number {
  return values.reduce((sum, value) => sum + Math.round(Number(value) || 0), 0);
}

/** Quantity times unit price, in minor units, rounded once. */
export function lineTotalMinor(unitMinor: number, qty: number): number {
  return Math.round(Number(unitMinor) * Number(qty));
}

/** Percentage in basis points: 14% = 1400 bp, 2.5% = 250 bp. Rounded half up. */
export function rateMinor(baseMinor: number, rateBp: number): number {
  return Math.round((Number(baseMinor) * Number(rateBp)) / 10000);
}

export interface InvoiceLine {
  unitMinor: number;
  qty: number;
}

export interface InvoiceTotals {
  subtotalMinor: number;
  discountMinor: number;
  taxableMinor: number;
  taxMinor: number;
  totalMinor: number;
}

export interface InvoiceRules {
  /** percentage in basis points, e.g. 1400 = 14% */
  taxBp?: number;
  /** a fixed amount off, or a percentage off, never both */
  discountMinor?: number;
  discountBp?: number;
}

/**
 * Subtotal, then discount, then tax on what is left. The discount can never
 * make the invoice negative, and the tax is computed once on the discounted
 * amount rather than per line, so the printed total always adds up.
 */
export function invoiceTotals(lines: InvoiceLine[], rules: InvoiceRules = {}): InvoiceTotals {
  const subtotalMinor = sumMinor(lines.map(line => lineTotalMinor(line.unitMinor, line.qty)));
  let discountMinor = 0;
  if (rules.discountMinor != null) discountMinor = Math.max(0, Math.round(rules.discountMinor));
  else if (rules.discountBp != null) discountMinor = rateMinor(subtotalMinor, rules.discountBp);
  discountMinor = Math.min(discountMinor, subtotalMinor);
  const taxableMinor = subtotalMinor - discountMinor;
  const taxMinor = rules.taxBp ? rateMinor(taxableMinor, rules.taxBp) : 0;
  return { subtotalMinor, discountMinor, taxableMinor, taxMinor, totalMinor: taxableMinor + taxMinor };
}

export type PaymentState = 'PAID' | 'PARTIAL' | 'UNPAID';

/** A payment can be partial; the state says which, and never guesses. */
export function paymentState(totalMinor: number, paidMinor: number): PaymentState {
  const total = Math.round(Number(totalMinor) || 0);
  const paid = Math.round(Number(paidMinor) || 0);
  if (paid <= 0) return 'UNPAID';
  if (paid >= total) return 'PAID';
  return 'PARTIAL';
}

/** What is still owed, never below zero. */
export function balanceMinor(totalMinor: number, paidMinor: number): number {
  return Math.max(0, Math.round(Number(totalMinor) || 0) - Math.round(Number(paidMinor) || 0));
}

/** Change handed back when the patient pays cash over the total. */
export function changeMinor(tenderedMinor: number, totalMinor: number): number {
  return Math.max(0, Math.round(Number(tenderedMinor) || 0) - Math.round(Number(totalMinor) || 0));
}
