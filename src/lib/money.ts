export function fmtEGP(n: number): string {
  return `${Math.round(n).toLocaleString('en-US')} ج.م`;
}

export function total(items: { qty: number; price: number }[]): number {
  return items.reduce((s, i) => s + i.qty * i.price, 0);
}

/**
 * Invoice numbers are issued per clinic from a monotonic counter, so the
 * number is formatted in `@/lib/invoice-number` where the sequence lives.
 * Re-exported here because the invoice UI imports it from money.
 */
export { formatInvoiceNumber as invoiceNumber } from './invoice-number';
