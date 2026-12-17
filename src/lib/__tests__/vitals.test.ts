import { describe, expect, it } from 'vitest';
import { buildVitalTrends, validateVital } from '../vitals';

describe('vitals: what is impossible vs what is abnormal', () => {
  it('refuses values that cannot be a measurement', () => {
    expect(validateVital({ type: 'TEMPERATURE', value: 300 })).toMatchObject({ ok: false });
    expect(validateVital({ type: 'PULSE', value: 900 })).toMatchObject({ ok: false });
    expect(validateVital({ type: 'SPO2', value: 120 })).toMatchObject({ ok: false });
    expect(validateVital({ type: 'WEIGHT', value: -3 })).toMatchObject({ ok: false });
    expect(validateVital({ type: 'PULSE', value: Number.NaN })).toMatchObject({ ok: false });
    const bad = validateVital({ type: 'TEMPERATURE', value: 300 });
    expect(!bad.ok && bad.error).toMatch(/30/);
  });

  it('stores a real but abnormal value and flags it', () => {
    const high = validateVital({ type: 'PULSE', value: 132 });
    expect(high.ok).toBe(true);
    if (high.ok) {
      expect(high.flags).toHaveLength(1);
      expect(high.flags[0]).toMatch(/أعلى من الطبيعي/);
    }
    const low = validateVital({ type: 'GLUCOSE', value: 45 });
    expect(low.ok && low.flags[0]).toMatch(/أقل من الطبيعي/);
  });

  it('accepts a normal reading with no flags', () => {
    const normal = validateVital({ type: 'PULSE', value: 78 });
    expect(normal).toEqual({ ok: true, flags: [] });
  });

  it('treats blood pressure as two numbers that must make sense together', () => {
    const ok = validateVital({ type: 'BLOOD_PRESSURE', value: 120, value2: 80 });
    expect(ok).toEqual({ ok: true, flags: [] });

    expect(validateVital({ type: 'BLOOD_PRESSURE', value: 120 })).toMatchObject({ ok: false });
    expect(validateVital({ type: 'BLOOD_PRESSURE', value: 80, value2: 120 })).toMatchObject({ ok: false });

    const high = validateVital({ type: 'BLOOD_PRESSURE', value: 165, value2: 105 });
    expect(high.ok).toBe(true);
    if (high.ok) expect(high.flags).toHaveLength(2);

    // the second value belongs to blood pressure only
    expect(validateVital({ type: 'PULSE', value: 80, value2: 60 })).toMatchObject({ ok: false });
  });

  it('rejects an unknown type instead of storing it', () => {
    expect(validateVital({ type: 'HEIGHT_CM' as never, value: 170 })).toMatchObject({ ok: false });
  });
});

describe('vitals: last reading and trend', () => {
  const readings = [
    { type: 'PULSE' as const, value: 80, measuredAt: '2026-01-01T09:00:00Z' },
    { type: 'PULSE' as const, value: 96, measuredAt: '2026-03-01T09:00:00Z' },
    { type: 'PULSE' as const, value: 88, measuredAt: '2026-02-01T09:00:00Z' },
    { type: 'BLOOD_PRESSURE' as const, value: 118, value2: 76, measuredAt: '2026-03-02T09:00:00Z' },
    { type: 'TEMPERATURE' as const, value: 38.6, measuredAt: '2026-03-02T09:05:00Z' },
  ];

  it('keeps the newest reading per type, newest first in the trend', () => {
    const trends = buildVitalTrends(readings);
    const pulse = trends.find(t => t.type === 'PULSE');
    expect(pulse?.display).toBe('96');
    expect(pulse?.trend).toEqual([80, 88, 96]);
    expect(pulse?.abnormal).toBe(false);
  });

  it('shows blood pressure as systolic/diastolic and flags a fever', () => {
    const trends = buildVitalTrends(readings);
    expect(trends.find(t => t.type === 'BLOOD_PRESSURE')?.display).toBe('118/76');
    expect(trends.find(t => t.type === 'TEMPERATURE')?.abnormal).toBe(true);
  });

  it('leaves out types the patient has no reading for', () => {
    const trends = buildVitalTrends(readings);
    expect(trends.map(t => t.type).sort()).toEqual(['BLOOD_PRESSURE', 'PULSE', 'TEMPERATURE']);
  });

  it('caps the trend at the last five readings', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      type: 'PULSE' as const, value: 60 + i, measuredAt: new Date(2026, 0, i + 1).toISOString(),
    }));
    const pulse = buildVitalTrends(many).find(t => t.type === 'PULSE');
    expect(pulse?.trend).toEqual([64, 65, 66, 67, 68]);
  });
});
