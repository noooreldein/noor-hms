import { describe, expect, it } from 'vitest';
import { parseInvoiceBody } from '../invoices';

describe('reading an invoice body', () => {
  it('adds the lines up in piastres', () => {
    const parsed = parseInvoiceBody({
      lines: [
        { description: 'كشف', qty: 1, unitMinor: 30000 },
        { description: 'أشعة', qty: 2, unitMinor: 7500 },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.totals.subtotalMinor).toBe(45000);
    expect(parsed.value.totals.totalMinor).toBe(45000);
    expect(parsed.value.lines.map(l => l.lineTotalMinor)).toEqual([30000, 15000]);
  });

  it('reads a price typed in pounds, including Arabic-Indic digits', () => {
    const parsed = parseInvoiceBody({
      items: [{ desc: 'كشف', qty: 1, price: '١٥٠' }, { desc: 'متابعة', qty: 2, price: '75.5' }],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.lines.map(l => l.unitMinor)).toEqual([15000, 7550]);
    expect(parsed.value.totals.subtotalMinor).toBe(30100);
  });

  it('applies the discount before the tax, in one place', () => {
    const parsed = parseInvoiceBody({
      lines: [{ description: 'كشف', qty: 1, unitMinor: 100000 }],
      discountBp: 1000, // 10%
      taxBp: 1400,      // 14%
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.totals.discountMinor).toBe(10000);
    expect(parsed.value.totals.taxMinor).toBe(12600);
    expect(parsed.value.totals.totalMinor).toBe(102600);
  });

  it('refuses what cannot be printed', () => {
    expect(parseInvoiceBody({ lines: [] }).ok).toBe(false);
    expect(parseInvoiceBody({ lines: [{ description: '', qty: 1, unitMinor: 100 }] }).ok).toBe(false);
    expect(parseInvoiceBody({ lines: [{ description: 'x', qty: -1, unitMinor: 100 }] }).ok).toBe(false);
    expect(parseInvoiceBody({ lines: [{ description: 'x', qty: 1, price: '12.345' }] }).ok).toBe(false);
    expect(parseInvoiceBody({ lines: [{ description: 'x', qty: 1, unitMinor: 100 }], taxBp: 20000 }).ok).toBe(false);
  });
});
