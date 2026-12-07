import { describe, expect, it } from 'vitest';
import {
  balanceMinor, changeMinor, formatMinor, invoiceTotals, lineTotalMinor, parseAmount,
  paymentState, rateMinor, sumMinor,
} from '../money-units';

describe('money is whole piastres', () => {
  it('parses what a person types', () => {
    expect(parseAmount('1200')).toEqual({ ok: true, minor: 120000 });
    expect(parseAmount('1,200.5')).toEqual({ ok: true, minor: 120050 });
    expect(parseAmount(' 1200.50 ')).toEqual({ ok: true, minor: 120050 });
    expect(parseAmount('١٢٠٠')).toEqual({ ok: true, minor: 120000 });
    expect(parseAmount('0.05')).toEqual({ ok: true, minor: 5 });
    expect(parseAmount(300)).toEqual({ ok: true, minor: 30000 });
  });

  it('refuses what cannot be money', () => {
    expect(parseAmount('12.345').ok).toBe(false);
    expect(parseAmount('-5').ok).toBe(false);
    expect(parseAmount('abc').ok).toBe(false);
    expect(parseAmount('').ok).toBe(false);
  });

  it('adds up without float drift', () => {
    // 0.1 + 0.2 in floats is 0.30000000000000004
    expect(sumMinor([10, 20])).toBe(30);
    expect(lineTotalMinor(3335, 3)).toBe(10005);
    expect(formatMinor(30)).toBe('0.30 EGP');
    expect(formatMinor(120050)).toBe('1,200.50 EGP');
    expect(formatMinor(-250)).toBe('-2.50 EGP');
  });

  it('rounds a percentage half up, in basis points', () => {
    expect(rateMinor(10000, 1400)).toBe(1400); // 14% of 100.00
    expect(rateMinor(10005, 1400)).toBe(1401); // 14.007 -> 14.01
    expect(rateMinor(100, 250)).toBe(3); // 2.5% of 1.00 = 0.025 -> 0.03
  });

  it('computes an invoice in one place', () => {
    const totals = invoiceTotals(
      [{ unitMinor: 30000, qty: 1 }, { unitMinor: 7500, qty: 2 }],
      { taxBp: 1400, discountMinor: 5000 },
    );
    expect(totals.subtotalMinor).toBe(45000);
    expect(totals.discountMinor).toBe(5000);
    expect(totals.taxableMinor).toBe(40000);
    expect(totals.taxMinor).toBe(5600);
    expect(totals.totalMinor).toBe(45600);
    // the printed parts add up to the printed total
    expect(totals.taxableMinor + totals.taxMinor).toBe(totals.totalMinor);
  });

  it('never lets a discount turn the invoice negative', () => {
    const totals = invoiceTotals([{ unitMinor: 1000, qty: 1 }], { discountMinor: 5000 });
    expect(totals.discountMinor).toBe(1000);
    expect(totals.totalMinor).toBe(0);
  });

  it('takes a percentage discount off the subtotal', () => {
    const totals = invoiceTotals([{ unitMinor: 20000, qty: 2 }], { discountBp: 1000 });
    expect(totals.discountMinor).toBe(4000);
    expect(totals.taxableMinor).toBe(36000);
  });

  it('tracks a partial payment without pretending it is paid', () => {
    expect(paymentState(45600, 0)).toBe('UNPAID');
    expect(paymentState(45600, 20000)).toBe('PARTIAL');
    expect(paymentState(45600, 45600)).toBe('PAID');
    expect(paymentState(45600, 50000)).toBe('PAID');
    expect(balanceMinor(45600, 20000)).toBe(25600);
    expect(balanceMinor(45600, 50000)).toBe(0);
    expect(changeMinor(50000, 45600)).toBe(4400);
  });
});
