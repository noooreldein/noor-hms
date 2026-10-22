export function fmtEGP(n: number): string {
  return `${Math.round(n).toLocaleString('en-US')} ج.م`;
}

export function total(items: { qty: number; price: number }[]): number {
  return items.reduce((s, i) => s + i.qty * i.price, 0);
}

export function invoiceNumber(seq: number): string {
  const d = new Date();
  return `INV-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}-${String(seq).padStart(4, '0')}`;
}
