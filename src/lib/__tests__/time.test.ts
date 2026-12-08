import { describe, expect, it } from 'vitest';
import {
  addDaysToDateKey, dateKeyInZone, isValidDateKey, isValidTimezone, labelToMinutes,
  minutesToLabel, wallClockInZone, weekdayOfDateKey, zonedWallClockToUtc,
} from '../time';

const CAIRO = 'Africa/Cairo';

describe('wall clock <-> instant', () => {
  it('turns a Cairo wall clock into the right UTC instant (winter, +2)', () => {
    const instant = zonedWallClockToUtc('2026-01-15', 9 * 60, CAIRO);
    expect(instant.toISOString()).toBe('2026-01-15T07:00:00.000Z');
  });

  it('turns a Cairo wall clock into the right UTC instant (summer, +3)', () => {
    const instant = zonedWallClockToUtc('2026-07-15', 9 * 60, CAIRO);
    expect(instant.toISOString()).toBe('2026-07-15T06:00:00.000Z');
  });

  it('round-trips every half hour of a normal day', () => {
    for (let minute = 0; minute < 24 * 60; minute += 30) {
      const instant = zonedWallClockToUtc('2026-03-10', minute, CAIRO);
      const back = wallClockInZone(instant, CAIRO);
      expect(back.dateKey).toBe('2026-03-10');
      expect(back.minuteOfDay).toBe(minute);
    }
  });

  it('knows which calendar day an instant falls on in the clinic zone', () => {
    // 22:30 UTC on Jan 1 is already Jan 2 in Cairo (+2)
    expect(dateKeyInZone(new Date('2026-01-01T22:30:00Z'), CAIRO)).toBe('2026-01-02');
    expect(dateKeyInZone(new Date('2026-01-01T21:30:00Z'), CAIRO)).toBe('2026-01-01');
  });
});

describe('date keys', () => {
  it('validates the shape and the real calendar', () => {
    expect(isValidDateKey('2026-12-07')).toBe(true);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('07/12/2026')).toBe(false);
  });

  it('adds days across month and year boundaries', () => {
    expect(addDaysToDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDateKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysToDateKey('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('computes the weekday with 0 = Sunday', () => {
    expect(weekdayOfDateKey('2026-01-01')).toBe(4); // Thursday
    expect(weekdayOfDateKey('2026-12-06')).toBe(0); // Sunday
  });
});

describe('time labels', () => {
  it('formats and parses minute-of-day', () => {
    expect(minutesToLabel(0)).toBe('00:00');
    expect(minutesToLabel(9 * 60 + 5)).toBe('09:05');
    expect(minutesToLabel(23 * 60 + 59)).toBe('23:59');
    expect(labelToMinutes('09:05')).toBe(545);
    expect(labelToMinutes('9:05')).toBe(545);
    expect(labelToMinutes('24:00')).toBeNull();
    expect(labelToMinutes('nope')).toBeNull();
  });

  it('accepts real IANA zones only', () => {
    expect(isValidTimezone(CAIRO)).toBe(true);
    expect(isValidTimezone('Mars/Olympus')).toBe(false);
  });
});
