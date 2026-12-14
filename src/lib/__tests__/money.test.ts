import { describe, expect, it } from 'vitest';
import { fmtEGP, invoiceNumber, readAmount } from '../money';

describe('money', () => {
  it('formats piastres as pounds with two decimals and Western digits', () => {
    // the space before the currency is a no-break space: an amount and its
    // currency are one unit and must not break across two lines
    expect(fmtEGP(150000)).toBe('1,500.00\u00a0ج.م');
    expect(fmtEGP(5)).toBe('0.05\u00a0ج.م');
    expect(fmtEGP(123456789)).toBe('1,234,567.89\u00a0ج.م');
    expect(fmtEGP(150000)).not.toContain(' ');
    // never Arabic-Indic digits, even though the UI is Arabic
    expect(fmtEGP(150000)).not.toMatch(/[٠-٩]/);
  });

  it('reads an amount a person typed, including Arabic-Indic digits', () => {
    expect(readAmount('1200')).toEqual({ ok: true, minor: 120000 });
    expect(readAmount('١٢٠٠٫٥')).toEqual({ ok: true, minor: 120050 });
    expect(readAmount('abc').ok).toBe(false);
  });

  it('generates sequential invoice numbers', () => {
    expect(invoiceNumber(2026, 7)).toMatch(/^INV-\d{4}-0007$/);
  });
});
