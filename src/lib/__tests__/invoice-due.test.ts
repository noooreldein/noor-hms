import { describe, expect, it } from 'vitest';
import { dueDateFor, invoiceRemoval, isOverdue, outstandingOf } from '../invoice-status';

const TZ = 'Africa/Cairo';
const inv = (over: Partial<{ totalMinor: number; paidMinor: number; payerPaidMinor: number; dueAt: Date | null }>) => ({
  totalMinor: 10000, paidMinor: 0, payerPaidMinor: 0, dueAt: null as Date | null, ...over,
});

describe('dueDateFor', () => {
  it('term 0 falls due at the end of the issue day, in the clinic zone', () => {
    // 13/12/2026 09:00 Cairo
    const issued = new Date('2026-12-13T07:00:00Z');
    const due = dueDateFor(issued, 0, TZ);
    expect(due.toISOString()).toBe('2026-12-13T21:59:00.000Z'); // 23:59 Cairo (+02)
  });

  it('a term of 30 days lands on the thirtieth day after issue', () => {
    const issued = new Date('2026-12-13T07:00:00Z');
    const due = dueDateFor(issued, 30, TZ);
    expect(due.toISOString()).toBe('2027-01-12T21:59:00.000Z');
  });

  it('a negative or nonsense term is treated as due on issue', () => {
    const issued = new Date('2026-12-13T07:00:00Z');
    expect(dueDateFor(issued, -5, TZ).toISOString()).toBe(dueDateFor(issued, 0, TZ).toISOString());
    expect(dueDateFor(issued, Number.NaN, TZ).toISOString()).toBe(dueDateFor(issued, 0, TZ).toISOString());
  });
});

describe('isOverdue', () => {
  it('is false when nothing is owed, whatever the date', () => {
    expect(isOverdue(inv({ paidMinor: 10000, dueAt: new Date('2020-01-01') }), new Date('2026-12-13'))).toBe(false);
  });

  it('is false without a due date: no date, no late', () => {
    expect(isOverdue(inv({}), new Date('2026-12-13'))).toBe(false);
  });

  it('is false on the due day itself and true after it', () => {
    const due = new Date('2026-12-13T21:59:00Z');
    expect(isOverdue(inv({ dueAt: due }), new Date('2026-12-13T20:00:00Z'))).toBe(false);
    expect(isOverdue(inv({ dueAt: due }), new Date('2026-12-13T22:00:00Z'))).toBe(true);
  });

  it('counts the payer-paid share as settled', () => {
    const due = new Date('2026-12-01T00:00:00Z');
    expect(isOverdue(inv({ paidMinor: 4000, payerPaidMinor: 6000, dueAt: due }), new Date('2026-12-13'))).toBe(false);
    expect(outstandingOf(inv({ paidMinor: 4000, payerPaidMinor: 6000 }))).toBe(0);
  });

  it('accepts a string date, as a serialised invoice gives it', () => {
    expect(isOverdue({ ...inv({}), dueAt: '2026-12-01T00:00:00Z' as unknown as Date }, new Date('2026-12-13'))).toBe(true);
  });
});

describe('invoiceRemoval — which verb', () => {
  const base = { totalMinor: 10000, paidMinor: 0 };
  it('deletes an invoice that never took money and was never reported', () => {
    expect(invoiceRemoval(base)).toBe('delete');
  });
  it('refuses once money is on it: payments are corrected first', () => {
    expect(invoiceRemoval({ ...base, paidMinor: 1000 })).toBe('none');
    expect(invoiceRemoval({ ...base, payerPaidMinor: 5000 })).toBe('none');
  });
  it('a reported invoice is voided, never deleted', () => {
    expect(invoiceRemoval({ ...base, reportedAt: new Date() })).toBe('void');
    expect(invoiceRemoval({ ...base, paidMinor: 1000, reportedAt: new Date() })).toBe('void');
  });
  it('a voided invoice has nothing left to do', () => {
    expect(invoiceRemoval({ ...base, voidedAt: new Date(), reportedAt: new Date() })).toBe('none');
  });
});
