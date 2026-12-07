/**
 * Reports built from payments, not from invoice status.
 *
 * An invoice marked PAID is an opinion; a payment row is money that moved. The
 * daily close, the per-doctor figures and the revenue chart are all sums over
 * payments that are not voided, which is also why voiding a payment corrects
 * every report at once instead of leaving a stale total behind.
 *
 * Pure functions on purpose: the numbers that a clinic trusts are the numbers
 * worth unit-testing without a database.
 */
import type { PaymentMethod } from '@prisma/client';

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'كاش',
  CARD: 'بطاقة',
  WALLET: 'محفظة إلكترونية',
  TRANSFER: 'تحويل بنكي',
  OTHER: 'أخرى',
};

export const PAYMENT_METHODS: PaymentMethod[] = ['CASH', 'CARD', 'WALLET', 'TRANSFER', 'OTHER'];

export interface PaymentLike {
  amountMinor: number;
  method: PaymentMethod;
  receivedAt: Date | string;
  doctorId?: string | null;
  invoiceId?: string;
  tenderedMinor?: number | null;
  changeMinor?: number | null;
}

export interface MethodTotal {
  method: PaymentMethod;
  label: string;
  totalMinor: number;
  count: number;
}

export interface DailyTotals {
  totalMinor: number;
  count: number;
  byMethod: MethodTotal[];
  /** Cash taken in, and the change handed back out of it. */
  cashMinor: number;
  changeMinor: number;
}

/** Totals for one day (or any set of payments), split by method. */
export function summarizePayments(payments: PaymentLike[]): DailyTotals {
  const byMethod = new Map<PaymentMethod, MethodTotal>();
  let totalMinor = 0;
  let cashMinor = 0;
  let changeMinor = 0;

  for (const payment of payments) {
    const amount = Math.round(Number(payment.amountMinor) || 0);
    totalMinor += amount;
    const row = byMethod.get(payment.method)
      ?? { method: payment.method, label: METHOD_LABELS[payment.method] ?? payment.method, totalMinor: 0, count: 0 };
    row.totalMinor += amount;
    row.count += 1;
    byMethod.set(payment.method, row);
    if (payment.method === 'CASH') {
      cashMinor += Math.round(Number(payment.tenderedMinor ?? payment.amountMinor) || 0);
      changeMinor += Math.round(Number(payment.changeMinor) || 0);
    }
  }

  return {
    totalMinor,
    count: payments.length,
    byMethod: PAYMENT_METHODS.filter(m => byMethod.has(m)).map(m => byMethod.get(m)!),
    cashMinor,
    changeMinor,
  };
}

export interface DoctorTotals {
  doctorId: string | null;
  name: string;
  collectedMinor: number;
  payments: number;
  invoices: number;
}

/**
 * Money collected per doctor, from the doctor stamped on the payment (which is
 * copied from the invoice). Payments with no doctor are grouped under a single
 * "بدون طبيب" row so the rows always add up to the total collected.
 */
export function summarizeByDoctor(
  payments: PaymentLike[],
  doctors: { id: string; name: string }[],
): DoctorTotals[] {
  const names = new Map(doctors.map(d => [d.id, d.name]));
  const rows = new Map<string, DoctorTotals & { invoiceIds: Set<string> }>();

  for (const payment of payments) {
    const key = payment.doctorId ?? '';
    const row = rows.get(key) ?? {
      doctorId: payment.doctorId ?? null,
      name: payment.doctorId ? (names.get(payment.doctorId) ?? 'طبيب محذوف') : 'بدون طبيب',
      collectedMinor: 0,
      payments: 0,
      invoices: 0,
      invoiceIds: new Set<string>(),
    };
    row.collectedMinor += Math.round(Number(payment.amountMinor) || 0);
    row.payments += 1;
    if (payment.invoiceId) row.invoiceIds.add(payment.invoiceId);
    rows.set(key, row);
  }

  return [...rows.values()]
    .map(({ invoiceIds, ...row }) => ({ ...row, invoices: invoiceIds.size }))
    .sort((a, b) => b.collectedMinor - a.collectedMinor);
}

/** Revenue per month key (YYYY-MM) in the given zone, for the trend chart. */
export function monthlyRevenue(
  payments: PaymentLike[],
  monthKeys: string[],
  monthKeyOf: (date: Date | string) => string,
): { key: string; totalMinor: number; count: number }[] {
  const totals = new Map(monthKeys.map(key => [key, { key, totalMinor: 0, count: 0 }]));
  for (const payment of payments) {
    const bucket = totals.get(monthKeyOf(payment.receivedAt));
    if (!bucket) continue;
    bucket.totalMinor += Math.round(Number(payment.amountMinor) || 0);
    bucket.count += 1;
  }
  return monthKeys.map(key => totals.get(key)!);
}
