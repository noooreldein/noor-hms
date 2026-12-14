import { describe, expect, it } from 'vitest';
import { sumOutstanding } from '../invoice-status';

/**
 * The day-level total on the appointments screen. It is one number a desk acts on, so the cases
 * that matter are the ones where a naive sum lies: a bill paid by the insurer rather than the
 * patient, an overpayment, and a list where nothing is owed at all.
 */
describe('sumOutstanding', () => {
  it('adds only what is actually left, across patient and payer payments', () => {
    expect(sumOutstanding([
      { totalMinor: 30000, paidMinor: 0 },                      // 300.00 unpaid
      { totalMinor: 30000, paidMinor: 8000 },                   // 220.00 left
      { totalMinor: 20000, paidMinor: 0, payerPaidMinor: 5000 }, // payer settled 50.00
    ])).toEqual({ owedMinor: 30000 + 22000 + 15000, owingCount: 3 });
  });

  it('counts a fully paid bill as nothing owed and not as a visit that owes', () => {
    expect(sumOutstanding([
      { totalMinor: 25000, paidMinor: 25000 },
      { totalMinor: 25000, paidMinor: 10000, payerPaidMinor: 15000 },
    ])).toEqual({ owedMinor: 0, owingCount: 0 });
  });

  it('does not let an overpayment on one visit cancel what another patient owes', () => {
    expect(sumOutstanding([
      { totalMinor: 10000, paidMinor: 15000 },   // overpaid by 50.00
      { totalMinor: 30000, paidMinor: 0 },
    ])).toEqual({ owedMinor: 30000, owingCount: 1 });
  });

  it('is zero, not undefined, on an empty list', () => {
    expect(sumOutstanding([])).toEqual({ owedMinor: 0, owingCount: 0 });
  });
});
