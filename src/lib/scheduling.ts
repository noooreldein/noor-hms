/**
 * Slot generation — pure functions, no database, no clock of their own.
 *
 * Working ranges, breaks and time off are wall-clock minutes in the clinic
 * timezone. A slot is bookable when it fits inside a working range, does not
 * touch a break or a time-off block, is not already booked, exists on the
 * calendar (DST gaps are skipped), and is not in the past.
 */
import { minutesToLabel, wallClockInZone, zonedWallClockToUtc, weekdayOfDateKey } from './time';

export interface MinuteRange {
  startMinute: number;
  endMinute: number;
}

export interface Slot {
  /** ISO instant (UTC). */
  start: string;
  end: string;
  /** "09:30" in the clinic timezone, for the UI. */
  label: string;
  startMinute: number;
}

export interface BookedInterval {
  start: Date;
  end: Date;
}

export interface GenerateSlotsInput {
  /** Calendar date in the clinic timezone, YYYY-MM-DD. */
  dateKey: string;
  timeZone: string;
  /** Resolved working ranges for that weekday (already merged is fine too). */
  ranges: MinuteRange[];
  /** Breaks and time off inside the day; `allDay` blocks everything. */
  blocks?: MinuteRange[];
  allDayBlocked?: boolean;
  slotMinutes: number;
  booked?: BookedInterval[];
  /** Slots starting before this instant are not offered. */
  now?: Date;
}

/** Sort and merge overlapping/touching ranges. */
export function mergeRanges(ranges: MinuteRange[]): MinuteRange[] {
  const clean = ranges
    .filter(r => Number.isFinite(r.startMinute) && Number.isFinite(r.endMinute) && r.endMinute > r.startMinute)
    .map(r => ({ startMinute: Math.max(0, Math.min(1440, r.startMinute)), endMinute: Math.max(0, Math.min(1440, r.endMinute)) }))
    .sort((a, b) => a.startMinute - b.startMinute);
  const out: MinuteRange[] = [];
  for (const range of clean) {
    const last = out[out.length - 1];
    if (last && range.startMinute <= last.endMinute) {
      last.endMinute = Math.max(last.endMinute, range.endMinute);
    } else {
      out.push({ ...range });
    }
  }
  return out;
}

/** ranges minus blocks. */
export function subtractRanges(ranges: MinuteRange[], blocks: MinuteRange[]): MinuteRange[] {
  let current = mergeRanges(ranges);
  for (const block of mergeRanges(blocks)) {
    const next: MinuteRange[] = [];
    for (const range of current) {
      if (block.endMinute <= range.startMinute || block.startMinute >= range.endMinute) {
        next.push(range);
        continue;
      }
      if (block.startMinute > range.startMinute) {
        next.push({ startMinute: range.startMinute, endMinute: block.startMinute });
      }
      if (block.endMinute < range.endMinute) {
        next.push({ startMinute: block.endMinute, endMinute: range.endMinute });
      }
    }
    current = next;
  }
  return current;
}

/**
 * Working ranges for a weekday: the doctor's own rows win for that weekday,
 * otherwise the clinic defaults apply.
 */
export function resolveRangesForWeekday(
  weekday: number,
  doctorHours: { weekday: number; startMinute: number; endMinute: number }[],
  clinicHours: { weekday: number; startMinute: number; endMinute: number }[],
): MinuteRange[] {
  const own = doctorHours.filter(h => h.weekday === weekday);
  const source = own.length ? own : clinicHours.filter(h => h.weekday === weekday);
  return mergeRanges(source);
}

export function generateSlots(input: GenerateSlotsInput): Slot[] {
  if (input.allDayBlocked) return [];
  const { dateKey, timeZone, slotMinutes } = input;
  if (!Number.isFinite(slotMinutes) || slotMinutes < 5) return [];
  if (weekdayOfDateKey(dateKey) !== weekdayOfDateKey(dateKey)) return []; // defensive, keeps the helper pure

  const open = subtractRanges(input.ranges, input.blocks ?? []);
  const booked = (input.booked ?? []).map(b => ({ start: b.start.getTime(), end: b.end.getTime() }));
  const nowMs = input.now ? input.now.getTime() : 0;
  const slots: Slot[] = [];

  for (const range of open) {
    for (let minute = range.startMinute; minute + slotMinutes <= range.endMinute; minute += slotMinutes) {
      const start = zonedWallClockToUtc(dateKey, minute, timeZone);
      const end = zonedWallClockToUtc(dateKey, minute + slotMinutes, timeZone);

      // DST gap: the wall clock time does not exist on that date, so the
      // round trip lands somewhere else. Skip it instead of booking a ghost.
      const roundTrip = wallClockInZone(start, timeZone);
      if (roundTrip.dateKey !== dateKey || roundTrip.minuteOfDay !== minute) continue;

      if (start.getTime() < nowMs) continue;
      const s = start.getTime();
      const e = end.getTime();
      if (booked.some(b => s < b.end && e > b.start)) continue;

      slots.push({
        start: start.toISOString(),
        end: end.toISOString(),
        label: minutesToLabel(minute),
        startMinute: minute,
      });
    }
  }

  return slots.sort((a, b) => a.startMinute - b.startMinute);
}

/** Is this exact instant a bookable slot start? Used to validate bookings. */
export function slotIsAvailable(input: GenerateSlotsInput, start: Date): boolean {
  return generateSlots(input).some(s => s.start === start.toISOString());
}

/** Length of a visit: the service's length wins over the doctor's default. */
export function resolveSlotMinutes(doctor: { slotMinutes: number }, service?: { minutes: number } | null): number {
  const minutes = service?.minutes ?? doctor.slotMinutes ?? 20;
  return Math.min(480, Math.max(5, minutes));
}
