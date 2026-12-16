'use client';
/**
 * The test catalogue, as a thing the lab manages.
 *
 * A price or a turnaround is not a text field someone corrects: it is a fact other things
 * depend on. Every edit here is recorded as a change with a time, the old value, the new
 * one and the person who made it, and a price change will not go through without a reason
 * — because a price is money somebody will ask about later.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/client';
import { Badge } from '@/components/ui/Badge';

interface Test {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string | null;
  section: string;
  specimenType: string;
  container: string | null;
  turnaroundHours: number;
  priceMinor: number;
  active: boolean;
  ranges: number;
  lastChange: { field: string; oldValue: string | null; newValue: string | null; changedAt: string } | null;
}

const FIELD: Record<string, string> = {
  priceMinor: 'السعر',
  turnaroundHours: 'زمن الاستجابة',
  section: 'القسم',
  container: 'الحاوية',
  specimenType: 'نوع العينة',
  nameAr: 'الاسم',
  active: 'مفعّل',
};

const egp = (minor: number) => `${(minor / 100).toFixed(0)} ج.م`;

export default function CataloguePage() {
  const [rows, setRows] = useState<Test[] | null>(null);
  const [sections, setSections] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [field, setField] = useState('priceMinor');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(() => {
    api('/api/lab/tests').then(res => setRows((res as any)?.tests ?? listOf<Test>(res))).catch(() => setRows([]));
    api('/api/lab/sections')
      .then(res => {
        const list = (res as any)?.sections ?? [];
        setSections(Object.fromEntries(list.map((x: any) => [x.code, x.nameAr])));
      })
      .catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  function startEdit(t: Test) {
    setEditing(t.id);
    setField('priceMinor');
    setValue(String(t.priceMinor / 100));
    setReason('');
    setNote('');
  }

  async function save(t: Test) {
    setNote('');
    try {
      // a price is edited in pounds and stored in piastres, one conversion, one place
      const payload = field === 'priceMinor'
        ? { field, value: Math.round(Number(value) * 100), reason }
        : { field, value, reason };
      await api(`/api/lab/tests/${t.id}`, { method: 'PATCH', body: payload });
      setEditing(null);
      load();
    } catch (e: any) {
      setNote(e?.message ?? 'مش قادر أحفظ التغيير');
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">كتالوج التحاليل</h1>
        <Link href="/dashboard/lab/worklist" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</Link>
      </div>
      {note && <div className="mb-3 rounded-xl bg-bad-fill px-3 py-2 text-xs font-bold text-bad-ink">{note}</div>}

      {rows === null ? (
        <div className="text-sm text-soft">جاري التحميل...</div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="th text-right">التحليل</th>
                <th className="th text-right">القسم</th>
                <th className="th text-right">السعر</th>
                <th className="th hidden text-right sm:table-cell">الزمن</th>
                <th className="th hidden text-right sm:table-cell">العينة</th>
                <th className="th text-right">آخر تغيير</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {rows.map(t => (
                <tr key={t.id} className="border-t border-line align-top">
                  <td className="td">
                    <div className="font-bold text-ink">{t.nameAr}</div>
                    <div className="text-[11px] text-soft" dir="ltr">{t.code}{t.nameEn ? ` · ${t.nameEn}` : ''}</div>
                  </td>
                  <td className="td text-xs">{sections[t.section] ?? t.section}</td>
                  <td className="td font-mono text-sm">{egp(t.priceMinor)}</td>
                  <td className="td hidden text-xs text-soft sm:table-cell">{t.turnaroundHours} س</td>
                  <td className="td hidden text-xs text-soft sm:table-cell" dir="ltr">{t.container ?? t.specimenType}</td>
                  <td className="td text-[11px] text-soft">
                    {t.lastChange
                      ? <>{FIELD[t.lastChange.field] ?? t.lastChange.field}: {t.lastChange.oldValue ?? '—'} ← {t.lastChange.newValue ?? '—'}</>
                      : 'لسه مفيش تغيير'}
                  </td>
                  <td className="td">
                    <button onClick={() => startEdit(t)} className="rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-ink">
                      تعديل
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <div className="py-10 text-center text-sm text-soft">مفيش تحاليل في الكتالوج</div>}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-4">
            <div className="mb-2 text-sm font-extrabold">تعديل: {rows?.find(r => r.id === editing)?.nameAr}</div>
            <label className="mb-1 block text-xs text-soft">الحقل</label>
            <select value={field} onChange={e => setField(e.target.value)}
              className="mb-2 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm">
              {Object.entries(FIELD).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <label className="mb-1 block text-xs text-soft">
              {field === 'priceMinor' ? 'السعر بالجنيه' : 'القيمة الجديدة'}
            </label>
            <input value={value} onChange={e => setValue(e.target.value)} dir={field === 'priceMinor' ? 'ltr' : undefined}
              className="mb-2 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
            <label className="mb-1 block text-xs text-soft">
              السبب {field === 'priceMinor' ? '(مطلوب لتغيير السعر)' : '(اختياري)'}
            </label>
            <input value={reason} onChange={e => setReason(e.target.value)}
              className="mb-3 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setEditing(null)} className="rounded-xl border border-line px-3 py-2 text-xs font-bold text-soft">إلغاء</button>
              <button onClick={() => { const t = rows?.find(r => r.id === editing); if (t) save(t); }}
                className="rounded-xl bg-primary-600 px-4 py-2 text-xs font-extrabold text-primary-ink">
                سجّل التغيير
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
