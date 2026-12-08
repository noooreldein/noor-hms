import { describe, expect, it } from 'vitest';
import {
  generateSlots, mergeRanges, resolveRangesForWeekday, resolveSlotMinutes, subtractRanges,
} from '../scheduling';
import { zonedWallClockToUtc } from '../time';

const CAIRO = 'Africa/Cairo';
const H = (h: number, m = 0) => h * 60 + m;

describe('ranges', () => {
  it('merges overlapping and touching ranges, and drops empty ones', () => {
    expect(mergeRanges([
      { startMinute: H(9), endMinute: H(12) },
      { startMinute: H(12), endMinute: H(14) },
      { startMinute: H(10), endMinute: H(11) },
      { startMinute: H(15), endMinute: H(15) },
    ])).toEqual([{ startMinute: H(9), endMinute: H(14) }]);
  });

  it('subtracts a break from the middle of the day', () => {
    expect(subtractRanges(
      [{ startMinute: H(9), endMinute: H(17) }],
      [{ startMinute: H(13), endMinute: H(14) }],
    )).toEqual([
      { startMinute: H(9), endMinute: H(13) },
      { startMinute: H(14), endMinute: H(17) },
    ]);
  });

  it('subtracts a break that starts before the day and one that ends after it', () => {
    expect(subtractRanges(
      [{ startMinute: H(9), endMinute: H(12) }],
      [{ startMinute: 0, endMinute: H(10) }, { startMinute: H(11), endMinute: 1440 }],
    )).toEqual([{ startMinute: H(10), endMinute: H(11) }]);
  });

  it('uses the doctor own hours for a weekday and the clinic default otherwise', () => {
    const doctorHours = [{ weekday: 6, startMinute: H(10), endMinute: H(14) }];
    const clinicHours = [
      { weekday: 6, startMinute: H(9), endMinute: H(17) },
      { weekday: 0, startMinute: H(9), endMinute: H(13) },
    ];
    expect(resolveRangesForWeekday(6, doctorHours, clinicHours)).toEqual([{ startMinute: H(10), endMinute: H(14) }]);
    expect(resolveRangesForWeekday(0, doctorHours, clinicHours)).toEqual([{ startMinute: H(9), endMinute: H(13) }]);
    expect(resolveRangesForWeekday(1, doctorHours, clinicHours)).toEqual([]);
  });
});

describe('slot generation', () => {
  const base = { dateKey: '2026-12-07', timeZone: CAIRO, slotMinutes: 30 };

  it('walks the working range in appointment-length steps', () => {
    const slots = generateSlots({ ...base, ranges: [{ startMinute: H(9), endMinute: H(11) }] });
    expect(slots.map(s => s.label)).toEqual(['09:00', '09:30', '10:00', '10:30']);
    expect(slots[0].start).toBe('2026-12-07T07:00:00.000Z');
    expect(slots[0].end).toBe('2026-12-07T07:30:00.000Z');
  });

  it('leaves the break out and does not straddle it', () => {
    const slots = generateSlots({
      ...base,
      ranges: [{ startMinute: H(9), endMinute: H(11) }],
      blocks: [{ startMinute: H(9, 30), endMinute: H(10) }],
    });
    expect(slots.map(s => s.label)).toEqual(['09:00', '10:00', '10:30']);
  });

  it('skips slots that are already booked', () => {
    const slots = generateSlots({
      ...base,
      ranges: [{ startMinute: H(9), endMinute: H(11) }],
      booked: [{
        start: zonedWallClockToUtc('2026-12-07', H(9, 30), CAIRO),
        end: zonedWallClockToUtc('2026-12-07', H(10), CAIRO),
      }],
    });
    expect(slots.map(s => s.label)).toEqual(['09:00', '10:00', '10:30']);
  });

  it('never offers a slot that already started', () => {
    const slots = generateSlots({
      ...base,
      ranges: [{ startMinute: H(9), endMinute: H(11) }],
      now: zonedWallClockToUtc('2026-12-07', H(9, 45), CAIRO),
    });
    expect(slots.map(s => s.label)).toEqual(['10:00', '10:30']);
  });

  it('returns nothing on a day off or a closed day', () => {
    expect(generateSlots({ ...base, ranges: [{ startMinute: H(9), endMinute: H(11) }], allDayBlocked: true })).toEqual([]);
    expect(generateSlots({ ...base, ranges: [] })).toEqual([]);
  });

  it('honours a service length shorter than the doctor default', () => {
    const slots = generateSlots({ ...base, slotMinutes: 20, ranges: [{ startMinute: H(9), endMinute: H(10) }] });
    expect(slots.map(s => s.label)).toEqual(['09:00', '09:20', '09:40']);
  });

  it('skips wall-clock times that do not exist because the clocks jumped forward', () => {
    // Egypt moves to DST at 00:00 on the last Friday of April: 00:00-01:00 does not exist
    const slots = generateSlots({
      dateKey: '2026-04-24', timeZone: CAIRO, slotMinutes: 30,
      ranges: [{ startMinute: 0, endMinute: H(3) }],
    });
    const labels = slots.map(s => s.label);
    expect(labels).not.toContain('00:00');
    expect(labels).not.toContain('00:30');
    expect(labels).toContain('01:00');
  });

  it('keeps the length of the visit equal to the slot length', () => {
    const slots = generateSlots({ ...base, slotMinutes: 45, ranges: [{ startMinute: H(9), endMinute: H(11) }] });
    for (const slot of slots) {
      expect(new Date(slot.end).getTime() - new Date(slot.start).getTime()).toBe(45 * 60 * 1000);
    }
  });
});

describe('visit length', () => {
  it('prefers the service length over the doctor default, inside sane bounds', () => {
    expect(resolveSlotMinutes({ slotMinutes: 20 })).toBe(20);
    expect(resolveSlotMinutes({ slotMinutes: 20 }, { minutes: 45 })).toBe(45);
    expect(resolveSlotMinutes({ slotMinutes: 20 }, { minutes: 1 })).toBe(5);
    expect(resolveSlotMinutes({ slotMinutes: 20 }, { minutes: 900 })).toBe(480);
  });
});
