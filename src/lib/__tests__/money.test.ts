import { describe, expect, it } from 'vitest';
import { fmtEGP, invoiceNumber, total } from '../money';

describe('money', () => {
  it('formats EGP', () => {
    expect(fmtEGP(1500)).toContain('1,500');
    expect(fmtEGP(1500)).toContain('ج.م');
  });
  it('computes line totals', () => {
    expect(total([{ qty: 2, price: 30 }, { qty: 1, price: 40 }])).toBe(100);
  });
  it('generates sequential invoice numbers', () => {
    expect(invoiceNumber(2026, 7)).toMatch(/^INV-\d{4}-0007$/);
  });
});
