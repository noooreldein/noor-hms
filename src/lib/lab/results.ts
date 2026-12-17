/**
 * The range a value is printed beside — and nothing else.
 *
 * The lab's rule, in the owner's words: «ابعد عن قيم التحاليل، انت بتبني نظام إدارة
 * معمل وخلاص». The system carries what the analyser produced and what the lab's own
 * reference range says; it does not calculate, interpret, or decide. Whether a number
 * is high, low, or dangerous is the lab's responsibility and the lab's liability, and
 * a system that forms that view has taken both.
 *
 * So this file holds what a report needs and no judgement: which range applies to this
 * patient at this age and sex, how old they were on the day, and where the turnaround
 * clock stands. `flagFor`, `isPanic`, `deltaExceeded` and `FLAG_LABEL` were here and are
 * gone — see docs/LAB.md, «لا رأي للنظام في القيمة». A test holds the absence:
 * src/lib/__tests__/no-computed-verdict.test.ts.
 *
 * What stays beside the number: the unit, the range the lab configured, the analyser's
 * own flag character (`instrumentFlag`) carried verbatim, who entered it, who approved
 * it and when, and which machine produced it.
 */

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

/**
 * One row of the authorisation queue, and nothing more.
 *
 * Its shape is fixed on purpose. A scan for verdict names catches the obvious way an opinion comes
 * back; this catches the quiet one — a new field whose value could only come from a comparison. If a
 * key is added here, the test that pins this shape fails, and whoever added it has to say why.
 */
export interface QueueRowSource {
  id: string;
  patient: { name: string };
  orderLine: { test: { nameAr: string; section: string }; order: { priority: string } };
  valueNumeric: number | null;
  valueText: string | null;
  unit: string | null;
  enteredById: string | null;
  rangeLow: number | null;
  rangeHigh: number | null;
  enteredAt: Date | null;
}

export const QUEUE_ROW_KEYS = [
  'id', 'patientName', 'testName', 'section', 'priority', 'value', 'unit',
  'enteredById', 'enteredByName', 'rangeLow', 'rangeHigh', 'enteredAt', 'waitingMinutes', 'isMine',
] as const;

export function queueRow(
  r: QueueRowSource,
  opts: { entererName?: string | null; meId?: string | null; now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  return {
    id: r.id,
    patientName: r.patient.name,
    testName: r.orderLine.test.nameAr,
    section: r.orderLine.test.section,
    priority: r.orderLine.order.priority,
    value: r.valueNumeric != null ? `${r.valueNumeric}` : r.valueText,
    unit: r.unit,
    enteredById: r.enteredById,
    enteredByName: r.enteredById ? opts.entererName ?? null : null,
    rangeLow: r.rangeLow,
    rangeHigh: r.rangeHigh,
    enteredAt: r.enteredAt,
    waitingMinutes: r.enteredAt ? Math.max(0, Math.round((now.getTime() - r.enteredAt.getTime()) / 60000)) : null,
    isMine: r.enteredById === (opts.meId ?? null),
  };
}
