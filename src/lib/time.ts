/**
 * Timezone helpers — no dependencies, Intl only.
 *
 * Rule for the whole scheduling feature: every instant in the database is UTC
 * (timestamptz). Wall-clock things (working hours, breaks, time off) are stored
 * as minutes from midnight plus a calendar date in the clinic's timezone, and
 * are only turned into instants here. Nothing does naive local arithmetic.
 */

export const DEFAULT_TIMEZONE = 'Africa/Cairo';

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function partsInZone(instant: Date, timeZone: string) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const parts = dtf.formatToParts(instant);
  const pick = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour') % 24, // some engines render midnight as 24
    minute: pick('minute'),
    second: pick('second'),
  };
}

/** Offset of the zone at that instant: local wall clock minus UTC, in ms. */
export function zoneOffsetMs(instant: Date, timeZone: string): number {
  const p = partsInZone(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * Turn a wall clock (calendar date + minutes from midnight) in `timeZone` into
 * an instant. Two passes cover DST: the first guess uses the offset at the
 * naive instant, the second uses the offset that actually applies.
 *
 * A wall clock that does not exist (spring-forward gap) resolves to an instant
 * whose local time is later; callers that care must round-trip the result with
 * `wallClockInZone` and skip it — `generateSlots` does exactly that.
 */
export function zonedWallClockToUtc(
  dateKey: string,
  minuteOfDay: number,
  timeZone: string,
): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  const naive = Date.UTC(y, m - 1, d, 0, minuteOfDay);
  const firstOffset = zoneOffsetMs(new Date(naive), timeZone);
  const firstGuess = naive - firstOffset;
  const secondOffset = zoneOffsetMs(new Date(firstGuess), timeZone);
  if (secondOffset === firstOffset) return new Date(firstGuess);
  return new Date(naive - secondOffset);
}

export interface WallClock {
  dateKey: string;
  minuteOfDay: number;
  weekday: number; // 0 = Sunday … 6 = Saturday
}

export function wallClockInZone(instant: Date, timeZone: string): WallClock {
  const p = partsInZone(instant, timeZone);
  const dateKey = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  return {
    dateKey,
    minuteOfDay: p.hour * 60 + p.minute,
    weekday: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay(),
  };
}

export function dateKeyInZone(instant: Date, timeZone: string): string {
  return wallClockInZone(instant, timeZone).dateKey;
}

/** Pure calendar arithmetic on a YYYY-MM-DD key (no timezone involved). */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

export function weekdayOfDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isValidDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

/** "09:30" for a minute-of-day value. */
export function minutesToLabel(minuteOfDay: number): string {
  const h = Math.floor(minuteOfDay / 60);
  const m = minuteOfDay % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** "09:30" → 570. Returns null when the text is not a valid time. */
export function labelToMinutes(label: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(label.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

/** Clinic-local rendering for anything the UI shows. */
export function formatInZone(
  instant: Date | string,
  timeZone: string,
  // dd/mm/yyyy by default: the one date order this product prints, on screen and
  // on paper, so no caller has to remember to ask for it
  options: Intl.DateTimeFormatOptions = {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  },
  locale = 'ar-EG',
): string {
  // Western digits on every screen: `ar-EG` alone renders ١:٠٠ م, which no
  // longer matches the printed page or the owner's bank statement. The words
  // stay Arabic, the numerals do not.
  return new Date(instant).toLocaleString(locale, { numberingSystem: 'latn', timeZone, ...options });
}

/** First instant of the current calendar month in `timeZone` (for monthly caps). */
export function monthStart(instant: Date = new Date(), timeZone = DEFAULT_TIMEZONE): Date {
  const p = partsInZone(instant, timeZone);
  return zonedWallClockToUtc(`${p.year}-${String(p.month).padStart(2, '0')}-01`, 0, timeZone);
}
