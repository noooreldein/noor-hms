/**
 * What a stock number means, decided once.
 *
 * For a pharmacy, out is a different fact from low: low is order soon, out is a
 * patient turned away at the counter. They were both rendering as the same red
 * pill on the dashboard while the pharmacy screen had it right, which is exactly
 * the kind of second copy of a rule this project tries to avoid.
 */
export type StockState = 'out' | 'low' | 'ok';

export function stockState(stock: number, lowAt: number): StockState {
  if (stock <= 0) return 'out';
  if (stock <= lowAt) return 'low';
  return 'ok';
}

export const STOCK_LABEL: Record<StockState, string> = {
  out: 'نفد',
  low: 'منخفض',
  ok: '',
};
