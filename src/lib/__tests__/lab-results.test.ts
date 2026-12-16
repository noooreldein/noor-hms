import { describe, expect, it } from 'vitest';
import { ageInDays, deltaExceeded, flagFor, isPanic, pickRange, tatState, type Range } from '../lab/results';
import { canAuthorise, defaultPolicy } from '../lab/policy';

const adult: Range = {
  sex: 'ANY', ageFromDays: 0, ageToDays: null, low: 3.5, high: 5.1,
  criticalLow: 2.5, criticalHigh: 6.5, textValue: null,
};
const neonatal: Range = {
  sex: 'ANY', ageFromDays: 0, ageToDays: 30, low: 3.0, high: 7.0,
  criticalLow: 2.0, criticalHigh: 9.0, textValue: null,
};
const femaleOnly: Range = {
  sex: 'F', ageFromDays: 0, ageToDays: null, low: 1.0, high: 2.0,
  criticalLow: null, criticalHigh: null, textValue: null,
};

describe('reference ranges', () => {
  it('picks the neonatal band for a 10-day-old and the adult one for an adult', () => {
    const ranges = [adult, neonatal];
    expect(pickRange(ranges, { sex: 'M', ageDays: 10 })).toBe(neonatal);
    expect(pickRange(ranges, { sex: 'M', ageDays: 9000 })).toBe(adult);
  });

  it('prefers a sex-specific range over the general one', () => {
    expect(pickRange([adult, femaleOnly], { sex: 'F', ageDays: 9000 })).toBe(femaleOnly);
    expect(pickRange([adult, femaleOnly], { sex: 'M', ageDays: 9000 })).toBe(adult);
  });

  it('counts age in whole days and refuses a birth date in the future', () => {
    const at = new Date('2026-12-16T12:00:00Z');
    expect(ageInDays('2026-12-06T12:00:00Z', at)).toBe(10);
    expect(ageInDays('2027-01-01T00:00:00Z', at)).toBeNull();
    expect(ageInDays(null, at)).toBeNull();
  });
});

describe('flagging', () => {
  it('flags inside, below and above the range', () => {
    expect(flagFor(4.2, adult)).toBe('NORMAL');
    expect(flagFor(3.0, adult)).toBe('LOW');
    expect(flagFor(6.0, adult)).toBe('HIGH');
  });

  it('flags a panic value before anything else, even inside a normal band', () => {
    const wide: Range = { ...adult, low: 1, high: 10, criticalLow: 2, criticalHigh: 8 };
    expect(flagFor(1.5, wide)).toBe('CRITICAL_LOW');
    expect(flagFor(9, wide)).toBe('CRITICAL_HIGH');
    expect(isPanic(flagFor(9, wide))).toBe(true);
    expect(isPanic(flagFor(4, wide))).toBe(false);
  });

  it('says nothing without a range or without a value', () => {
    expect(flagFor(4.2, null)).toBeNull();
    expect(flagFor(null, adult)).toBeNull();
  });
});

describe('delta check', () => {
  it('notices a move that is large relative to the previous value', () => {
    expect(deltaExceeded(4.0, 4.2, 0.2)).toBe(false);
    expect(deltaExceeded(4.0, 6.0, 0.2)).toBe(true);
    expect(deltaExceeded(0.4, 0.9, 0.2)).toBe(true);
  });

  it('has nothing to compare on a first result', () => {
    expect(deltaExceeded(null, 6, 0.2)).toBe(false);
    expect(deltaExceeded(4, null, 0.2)).toBe(false);
  });
});

describe('turnaround', () => {
  const ordered = new Date('2026-12-16T08:00:00Z');

  it('is late once the promise has passed', () => {
    expect(tatState(ordered, new Date('2026-12-16T20:00:00Z'), 24).state).toBe('NOT_STARTED');
    expect(tatState(ordered, new Date('2026-12-17T07:00:00Z'), 24).state).toBe('DUE_SOON');
    expect(tatState(ordered, new Date('2026-12-17T09:00:00Z'), 24).state).toBe('LATE');
  });

  it('judges a released result against the promise it was given', () => {
    expect(tatState(ordered, new Date(), 24, new Date('2026-12-17T06:00:00Z')).state).toBe('ON_TIME');
    expect(tatState(ordered, new Date(), 24, new Date('2026-12-17T10:00:00Z')).state).toBe('LATE');
  });
});

describe('who may authorise', () => {
  const manager = { id: 'u1', canAuthorise: true };
  const other = { id: 'u2', canAuthorise: true };
  const assistant = { id: 'u3', canAuthorise: false };

  it('defaults to a second person once the lab has more than one user', () => {
    expect(defaultPolicy(1)).toBe('SELF');
    expect(defaultPolicy(3)).toBe('SECOND_PERSON');
  });

  it('lets a small lab sign its own work under SELF', () => {
    expect(canAuthorise('SELF', { enteredById: 'u1' }, manager)).toEqual({ ok: true });
  });

  it('refuses the same person under SECOND_PERSON, and allows someone else', () => {
    expect(canAuthorise('SECOND_PERSON', { enteredById: 'u1' }, manager)).toEqual({ ok: false, reason: 'SAME_PERSON' });
    expect(canAuthorise('SECOND_PERSON', { enteredById: 'u1' }, other)).toEqual({ ok: true });
  });

  it('refuses someone who may not authorise at all, and refuses an empty result', () => {
    expect(canAuthorise('SELF', { enteredById: 'u1' }, assistant)).toEqual({ ok: false, reason: 'NOT_ALLOWED' });
    expect(canAuthorise('SELF', { enteredById: null }, manager)).toEqual({ ok: false, reason: 'NOT_ENTERED' });
  });
});
