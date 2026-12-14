'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { fmtDateTime } from '@/lib/dates';
import { DateText } from '@/components/Unit';

interface VitalRow {
  id: string; type: string; value: number; value2?: number | null; unit: string;
  measuredAt: string; inRange: boolean; flags: string[];
}
interface Trend {
  type: string; label: string; unit: string; display: string; abnormal: boolean; trend: number[];
}

/** The input each vital takes, and whether it needs a second number. */
const INPUTS: { type: string; label: string; unit: string; second?: string }[] = [
  { type: 'BLOOD_PRESSURE', label: 'ضغط الدم', unit: 'mmHg', second: 'الانبساطي' },
  { type: 'TEMPERATURE', label: 'درجة الحرارة', unit: '°C' },
  { type: 'PULSE', label: 'النبض', unit: 'نبضة/دقيقة' },
  { type: 'RESPIRATORY_RATE', label: 'معدل التنفس', unit: 'نفس/دقيقة' },
  { type: 'SPO2', label: 'تشبع الأكسجين', unit: '%' },
  { type: 'WEIGHT', label: 'الوزن', unit: 'كجم' },
  { type: 'HEIGHT', label: 'الطول', unit: 'سم' },
  { type: 'GLUCOSE', label: 'سكر الدم', unit: 'mg/dL' },
];

/** A trend as a line, drawn inline: no chart library. */
function Sparkline({ values, abnormal }: { values: number[]; abnormal: boolean }) {
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 56},${18 - ((v - min) / span) * 16}`)
    .join(' ');
  return (
    <svg width="56" height="20" viewBox="0 0 56 20" className="shrink-0" aria-hidden>
      <polyline points={points} fill="none" stroke={abnormal ? 'rgb(var(--bad))' : 'rgb(var(--primary))'} strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function VitalsPanel({ patientId }: { patientId: string }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<VitalRow[]>([]);
  const [trends, setTrends] = useState<Trend[]>([]);
  const [type, setType] = useState('BLOOD_PRESSURE');
  const [value, setValue] = useState('');
  const [value2, setValue2] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api(`/api/patients/${patientId}/vitals`)
      .then(d => { setRows(d.readings ?? []); setTrends(d.trends ?? []); })
      .catch(e => toast(e.message, 'err'));
  }, [patientId, toast]);
  useEffect(load, [load]);

  const current = INPUTS.find(i => i.type === type)!;

  const save = async () => {
    if (value === '') return toast('أدخل القيمة', 'err');
    setBusy(true);
    try {
      const res = await api(`/api/patients/${patientId}/vitals`, {
        method: 'POST',
        body: { type, value: Number(value), value2: current.second ? Number(value2) : null },
      });
      const flags: string[] = res.flags ?? [];
      toast(flags.length ? `تم الحفظ — ${flags[0]}` : 'تم حفظ القياس ✓', flags.length ? 'err' : 'ok');
      setValue(''); setValue2(''); load();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  return (
    <div className="card">
      <div className="card-head">
        <h3 className="font-bold">العلامات الحيوية</h3>
        <span className="badge bg-primary-50 text-primary-700">{rows.length} قياس</span>
      </div>
      <div className="card-body">
        {trends.length > 0 && (
          <div className="mb-4 grid gap-2 sm:grid-cols-2">
            {trends.map(t => (
              <div key={t.type} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2">
                <div>
                  <div className="text-[11px] text-slate-500">{t.label}</div>
                  <div className={`text-sm font-bold ${t.abnormal ? 'text-red-600' : 'text-slate-800'}`} dir="ltr">
                    {t.display} <span className="text-[10px] font-normal text-slate-400">{t.unit}</span>
                  </div>
                </div>
                <Sparkline values={t.trend} abnormal={t.abnormal} />
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
          <div className="min-w-36 grow">
            <label className="field-label">القياس</label>
            <select className="inp" value={type} onChange={e => { setType(e.target.value); setValue(''); setValue2(''); }}>
              {INPUTS.map(i => <option key={i.type} value={i.type}>{i.label} ({i.unit})</option>)}
            </select>
          </div>
          <div className="w-24">
            <label className="field-label">{current.second ? 'الانقباضي' : 'القيمة'}</label>
            <input className="inp" dir="ltr" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} />
          </div>
          {current.second && (
            <div className="w-24">
              <label className="field-label">{current.second}</label>
              <input className="inp" dir="ltr" inputMode="decimal" value={value2} onChange={e => setValue2(e.target.value)} />
            </div>
          )}
          <Button onClick={save} disabled={busy}>{busy ? '...' : 'إضافة'}</Button>
        </div>

        <div className="mt-3 max-h-64 overflow-y-auto">
          {rows.map(r => (
            <div key={r.id} className="flex items-center justify-between border-b border-slate-100 py-1.5 last:border-0">
              <span className="text-xs text-slate-500"><DateText value={r.measuredAt} time /></span>
              <span className={`text-sm font-semibold ${r.inRange ? '' : 'text-red-600'}`} dir="ltr">
                {r.value}{r.value2 != null ? `/${r.value2}` : ''} <span className="text-[10px] font-normal text-slate-400">{r.unit}</span>
              </span>
            </div>
          ))}
          {!rows.length && <div className="py-4 text-center text-xs text-slate-400">لا قياسات بعد</div>}
        </div>
      </div>
    </div>
  );
}

export default VitalsPanel;
