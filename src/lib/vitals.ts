/**
 * Vitals: what counts as a measurement, what is impossible, and what is
 * possible but worth showing in red.
 *
 * Two different limits per vital:
 *  - `plausible`: outside it the value cannot be a real measurement of a living
 *    patient (a temperature of 300, a pulse of 900), so it is refused;
 *  - `normal`: outside it the value is real but abnormal, so it is stored and
 *    flagged instead of being silently accepted as fine.
 */

export type VitalType =
  | 'BLOOD_PRESSURE' | 'TEMPERATURE' | 'PULSE' | 'RESPIRATORY_RATE'
  | 'SPO2' | 'WEIGHT' | 'HEIGHT' | 'GLUCOSE';

export interface VitalDefinition {
  type: VitalType;
  label: string;
  unit: string;
  /** second value, only for blood pressure (diastolic) */
  second?: { label: string; unit: string; plausible: [number, number]; normal: [number, number] };
  plausible: [number, number];
  normal: [number, number];
  decimals: number;
}

export const VITAL_DEFINITIONS: Record<VitalType, VitalDefinition> = {
  BLOOD_PRESSURE: {
    type: 'BLOOD_PRESSURE', label: 'ضغط الدم', unit: 'mmHg', decimals: 0,
    plausible: [40, 300], normal: [90, 140],
    second: { label: 'الانبساطي', unit: 'mmHg', plausible: [20, 200], normal: [60, 90] },
  },
  TEMPERATURE: { type: 'TEMPERATURE', label: 'درجة الحرارة', unit: '°C', decimals: 1, plausible: [30, 45], normal: [36, 37.9] },
  PULSE: { type: 'PULSE', label: 'النبض', unit: 'نبضة/دقيقة', decimals: 0, plausible: [20, 250], normal: [60, 100] },
  RESPIRATORY_RATE: { type: 'RESPIRATORY_RATE', label: 'معدل التنفس', unit: 'نفس/دقيقة', decimals: 0, plausible: [4, 80], normal: [12, 20] },
  SPO2: { type: 'SPO2', label: 'تشبع الأكسجين', unit: '%', decimals: 0, plausible: [50, 100], normal: [95, 100] },
  WEIGHT: { type: 'WEIGHT', label: 'الوزن', unit: 'كجم', decimals: 1, plausible: [0.5, 400], normal: [2, 250] },
  HEIGHT: { type: 'HEIGHT', label: 'الطول', unit: 'سم', decimals: 0, plausible: [20, 260], normal: [30, 220] },
  GLUCOSE: { type: 'GLUCOSE', label: 'سكر الدم', unit: 'mg/dL', decimals: 0, plausible: [10, 900], normal: [70, 140] },
};

export const VITAL_TYPES = Object.keys(VITAL_DEFINITIONS) as VitalType[];

export function isVitalType(value: unknown): value is VitalType {
  return typeof value === 'string' && value in VITAL_DEFINITIONS;
}

export interface VitalInput {
  type: VitalType;
  value: number;
  value2?: number | null;
}

export type VitalValidation =
  | { ok: true; flags: string[] }
  | { ok: false; error: string };

const round = (n: number, decimals: number) => Number(n.toFixed(decimals));

/** Range-check one reading before it is stored. */
export function validateVital(input: VitalInput): VitalValidation {
  const def = VITAL_DEFINITIONS[input.type];
  if (!def) return { ok: false, error: 'نوع القياس غير معروف' };

  const value = Number(input.value);
  if (!Number.isFinite(value)) return { ok: false, error: 'أدخل رقماً صحيحاً' };

  const [pMin, pMax] = def.plausible;
  if (value < pMin || value > pMax) {
    return { ok: false, error: `${def.label}: القيمة لازم تكون بين ${pMin} و ${pMax} ${def.unit}` };
  }

  const flags: string[] = [];
  const [nMin, nMax] = def.normal;
  if (value < nMin) flags.push(`${def.label} أقل من الطبيعي (${nMin}–${nMax} ${def.unit})`);
  if (value > nMax) flags.push(`${def.label} أعلى من الطبيعي (${nMin}–${nMax} ${def.unit})`);

  if (def.second) {
    const second = input.value2 == null ? NaN : Number(input.value2);
    if (!Number.isFinite(second)) return { ok: false, error: `${def.second.label} مطلوب` };
    const [sMin, sMax] = def.second.plausible;
    if (second < sMin || second > sMax) {
      return { ok: false, error: `${def.second.label}: القيمة لازم تكون بين ${sMin} و ${sMax} ${def.second.unit}` };
    }
    if (second >= value) return { ok: false, error: 'الضغط الانبساطي لازم يكون أقل من الانقباضي' };
    const [snMin, snMax] = def.second.normal;
    if (second < snMin) flags.push(`${def.second.label} أقل من الطبيعي (${snMin}–${snMax} ${def.second.unit})`);
    if (second > snMax) flags.push(`${def.second.label} أعلى من الطبيعي (${snMin}–${snMax} ${def.second.unit})`);
  } else if (input.value2 != null && Number(input.value2) !== 0) {
    return { ok: false, error: 'القياس ده بياخد قيمة واحدة' };
  }

  return { ok: true, flags };
}

export interface StoredVital extends VitalInput {
  id?: string;
  unit?: string;
  measuredAt: Date | string;
}

export interface VitalTrend {
  type: VitalType;
  label: string;
  unit: string;
  latest: StoredVital;
  /** value as displayed, e.g. "120/80" */
  display: string;
  /** true when the latest reading is outside the normal band */
  abnormal: boolean;
  /** up to the last five readings, newest first, as plain numbers for a sparkline */
  trend: number[];
}

/** Newest reading per type, plus the short trend the UI draws. */
export function buildVitalTrends(readings: StoredVital[]): VitalTrend[] {
  const byType = new Map<VitalType, StoredVital[]>();
  for (const reading of readings) {
    const list = byType.get(reading.type) ?? [];
    list.push(reading);
    byType.set(reading.type, list);
  }

  const out: VitalTrend[] = [];
  for (const type of VITAL_TYPES) {
    const list = (byType.get(type) ?? []).sort(
      (a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime(),
    );
    if (!list.length) continue;
    const def = VITAL_DEFINITIONS[type];
    const latest = list[0];
    const display = def.second
      ? `${round(latest.value, 0)}/${round(Number(latest.value2), 0)}`
      : `${round(latest.value, def.decimals)}`;
    const check = validateVital({ type, value: latest.value, value2: latest.value2 ?? null });
    out.push({
      type, label: def.label, unit: def.unit, latest, display,
      abnormal: check.ok ? check.flags.length > 0 : true,
      trend: list.slice(0, 5).map(r => round(r.value, def.decimals)).reverse(),
    });
  }
  return out;
}
