/**
 * What a result means, decided once.
 *
 * A laboratory's whole value is that a number is compared to the right range and
 * flagged the same way every time it is printed. That comparison is here, pure,
 * with no database and no edition: the entry screen, the worklist, the report and
 * the notice all ask the same functions, so a critical potassium cannot be
 * flagged on one screen and normal on another.
 *
 * The rules follow how a lab actually works rather than how a form is laid out:
 * a range depends on the patient's sex and age at the time of the test, a value
 * outside the critical limits is phoned to the doctor before anyone reviews it,
 * and a value that moved a long way since last time is worth a second look even
 * when it is still inside the range.
 */

export type Flag = 'NORMAL' | 'LOW' | 'HIGH' | 'CRITICAL_LOW' | 'CRITICAL_HIGH' | 'ABNORMAL';

export interface Range {
  sex: string;
  ageFromDays: number;
  ageToDays: number | null;
  low: number | null;
  high: number | null;
  criticalLow: number | null;
  criticalHigh: number | null;
  textValue: string | null;
  unit?: string | null;
}

/** Age in whole days, which is the unit a reference range is written in. */
export function ageInDays(birthDate: Date | string | null | undefined, at: Date): number | null {
  if (!birthDate) return null;
  const born = new Date(birthDate);
  if (Number.isNaN(born.getTime())) return null;
  const ms = at.getTime() - born.getTime();
  if (ms < 0) return null;
  return Math.floor(ms / 86_400_000);
}

/**
 * The range that applies to this patient.
 *
 * Sex-specific and age-specific ranges win over the general one; among equals
 * the narrowest age band wins, so a neonatal range is never shadowed by an
 * adult one that also says "any age".
 */
export function pickRange(
  ranges: Range[],
  patient: { sex?: string | null; ageDays: number | null },
): Range | null {
  const sex = (patient.sex ?? 'ANY').toUpperCase().startsWith('M') ? 'M' : patient.sex ? 'F' : 'ANY';
  const fits = ranges.filter(range => {
    if (range.sex !== 'ANY' && range.sex !== sex) return false;
    if (patient.ageDays == null) return range.ageFromDays === 0 && range.ageToDays == null;
    if (patient.ageDays < range.ageFromDays) return false;
    if (range.ageToDays != null && patient.ageDays > range.ageToDays) return false;
    return true;
  });
  if (!fits.length) return null;

  const specificity = (range: Range) =>
    (range.sex === 'ANY' ? 0 : 2) + (range.ageToDays == null && range.ageFromDays === 0 ? 0 : 1);
  return fits.sort((a, b) => specificity(b) - specificity(a))[0];
}

/**
 * Where a value sits against its range.
 *
 * The critical limits are checked first: a value can be inside the normal range
 * of a method and still be a panic value for the patient, and it is the panic
 * that gets a phone call.
 */
export function flagFor(value: number | null, range: Range | null): Flag | null {
  if (value == null || !Number.isFinite(value)) return null;
  if (!range) return null;

  if (range.criticalLow != null && value <= range.criticalLow) return 'CRITICAL_LOW';
  if (range.criticalHigh != null && value >= range.criticalHigh) return 'CRITICAL_HIGH';
  if (range.low != null && value < range.low) return 'LOW';
  if (range.high != null && value > range.high) return 'HIGH';
  if (range.low == null && range.high == null) return range.textValue ? 'ABNORMAL' : null;
  return 'NORMAL';
}

/** True for the two flags that mean "call the doctor now". */
export const isPanic = (flag: Flag | null): boolean =>
  flag === 'CRITICAL_LOW' || flag === 'CRITICAL_HIGH';

/**
 * A delta check: has this moved further than the method's own noise allows?
 *
 * Expressed as a fraction of the previous value, because a 0.2 change means
 * nothing on a glucose of 12 and everything on a TSH of 0.4. A lab sets the
 * threshold per test; this function only does the arithmetic.
 */
export function deltaExceeded(
  previous: number | null | undefined,
  current: number | null | undefined,
  thresholdFraction: number,
): boolean {
  if (previous == null || current == null) return false;
  if (!Number.isFinite(previous) || !Number.isFinite(current)) return false;
  if (previous === 0) return current !== 0;
  if (thresholdFraction <= 0) return false;
  return Math.abs(current - previous) / Math.abs(previous) > thresholdFraction;
}

export type TatState = 'ON_TIME' | 'DUE_SOON' | 'LATE' | 'NOT_STARTED';

/**
 * Turnaround: the promise is measured from accessioning to release, not from
 * when someone felt like starting.
 */
export function tatState(
  orderedAt: Date,
  now: Date,
  turnaroundHours: number,
  releasedAt?: Date | null,
): { state: TatState; dueAt: Date; hoursLeft: number } {
  const dueAt = new Date(orderedAt.getTime() + turnaroundHours * 3_600_000);
  if (releasedAt) {
    return {
      state: releasedAt <= dueAt ? 'ON_TIME' : 'LATE',
      dueAt,
      hoursLeft: (dueAt.getTime() - releasedAt.getTime()) / 3_600_000,
    };
  }
  const hoursLeft = (dueAt.getTime() - now.getTime()) / 3_600_000;
  if (hoursLeft < 0) return { state: 'LATE', dueAt, hoursLeft };
  if (hoursLeft <= Math.max(1, turnaroundHours * 0.25)) return { state: 'DUE_SOON', dueAt, hoursLeft };
  return { state: 'NOT_STARTED', dueAt, hoursLeft };
}

/** The Arabic label a screen or a report prints for a flag. */
export const FLAG_LABEL: Record<Flag, string> = {
  NORMAL: 'طبيعي',
  LOW: 'أقل من الطبيعي',
  HIGH: 'أعلى من الطبيعي',
  CRITICAL_LOW: 'منخفض بشكل خطير',
  CRITICAL_HIGH: 'مرتفع بشكل خطير',
  ABNORMAL: 'غير طبيعي',
};
