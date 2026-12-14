import { describe, expect, it } from 'vitest';
import { allocateAcrossInvoices } from '../payers';

/**
 * The rule that decides which invoice a company's money settled, tested directly. It is the rule
 * the invoice list, the payer statement and the money audit all read, so the cases that matter are
 * the ones where a plausible implementation differs: running out of money, an invoice that asks for
 * less than is left, and a transfer that covers nothing.
 */
const inv = (id: string, share: number) => ({ id, totalMinor: share, paidMinor: 0, payerShareMinor: share });

describe('allocateAcrossInvoices', () => {
  it('settles in the order it is given, which is the caller’s oldest-first order', () => {
    const result = allocateAcrossInvoices(30000, [inv('a', 20000), inv('b', 20000), inv('c', 20000)]);
    expect(result.map(r => r.settledMinor)).toEqual([20000, 10000, 0]);
  });

  it('never settles more than an invoice’s own share, and carries the rest forward', () => {
    const result = allocateAcrossInvoices(50000, [inv('a', 10000), inv('b', 40000)]);
    expect(result.map(r => r.settledMinor)).toEqual([10000, 40000]);
  });

  it('settles nothing when no money was transferred', () => {
    expect(allocateAcrossInvoices(0, [inv('a', 20000)]).map(r => r.settledMinor)).toEqual([0]);
  });

  it('leaves the surplus unallocated rather than inventing an invoice for it', () => {
    const result = allocateAcrossInvoices(90000, [inv('a', 20000)]);
    expect(result).toEqual([{ id: 'a', settledMinor: 20000 }]);
  });
});
