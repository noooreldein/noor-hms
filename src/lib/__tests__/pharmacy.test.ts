/**
 * Expiry arithmetic is the kind of thing that is silently wrong for a month
 * before anyone notices: a batch that expired today must still be sellable, a
 * batch expiring tomorrow must already warn, and a medicine with no expiry date
 * must not be treated as expired.
 */
import { describe, expect, it } from 'vitest';
import { EXPIRY_WARN_DAYS, daysUntil, expiryState, mergeLines } from '../pharmacy';

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const now = day('2026-12-08');

describe('expiry', () => {
  it('counts whole days to the expiry date', () => {
    expect(daysUntil('2026-12-08', now)).toBe(0);
    expect(daysUntil('2026-12-09', now)).toBe(1);
    expect(daysUntil('2026-12-07', now)).toBe(-1);
    expect(daysUntil('2027-01-07', now)).toBe(30);
  });

  it('treats the expiry day itself as still sellable', () => {
    expect(expiryState('2026-12-08', now)).toBe('expiring');
    expect(expiryState('2026-12-07', now)).toBe('expired');
    expect(expiryState('2026-12-09', now)).toBe('expiring');
  });

  it('warns inside the window and stays quiet outside it', () => {
    expect(expiryState('2027-01-07', now)).toBe('expiring');
    expect(expiryState('2027-01-08', now)).toBe('ok');
    expect(EXPIRY_WARN_DAYS).toBe(30);
  });

  it('does not call a medicine without an expiry date expired', () => {
    expect(expiryState(null, now)).toBe('none');
    expect(expiryState(undefined, now)).toBe('none');
    expect(expiryState('not a date', now)).toBe('none');
  });
});

describe('mergeLines', () => {
  it('adds up repeated lines for the same medicine', () => {
    expect(mergeLines([
      { medicineId: 'a', qty: 2 },
      { medicineId: 'b', qty: 1 },
      { medicineId: 'a', qty: 3 },
    ])).toEqual([{ medicineId: 'a', qty: 5 }, { medicineId: 'b', qty: 1 }]);
  });

  it('keeps a single line as it is', () => {
    expect(mergeLines([{ medicineId: 'a', qty: 1 }])).toEqual([{ medicineId: 'a', qty: 1 }]);
  });
});
