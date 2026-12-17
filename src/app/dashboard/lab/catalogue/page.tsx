'use client';
/**
 * The test catalogue, as a thing the lab manages.
 *
 * A price or a turnaround is not a text field someone corrects: it is a fact other things
 * depend on. Every edit here is recorded as a change with a time, the old value, the new
 * one and the person who made it, and a price change will not go through without a reason
 * — because a price is money somebody will ask about later.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/client';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { amountRun } from '@/lib/money';

interface Test {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string | null;
  unit: string | null;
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
  unit: 'الوحدة',
  active: 'مفعّل',
};

// one formatter for money: a hand-built string rounds, and a rounded price is a wrong price
const egp = (minor: number) => amountRun(minor);

export default function CataloguePage() {
  const [rows, setRows] = useState<Test[] | null>(null);
  const [sections, setSections] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [section, setSection] = useState('');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ code: '', nameAr: '', nameEn: '', section: 'CHEMISTRY', specimenType: 'BLOOD', container: '', unit: '', turnaroundHours: '24', price: '0' });
  const searchRef = useRef<HTMLInputElement>(null);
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
  // the cursor lands in the search box, the same way it lands in the barcode field on the
  // worklist: a catalogue of two hundred is used by typing, not by scrolling
  useEffect(() => { searchRef.current?.focus(); }, []);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? []).filter(t => {
      if (section && t.section !== section) return false;
      if (!needle) return true;
      return t.nameAr.includes(q.trim())
        || (t.nameEn ?? '').toLowerCase().includes(needle)
        || t.code.toLowerCase().includes(needle);
    });
  }, [rows, q, section]);

  const sectionCodes = useMemo(() => [...new Set((rows ?? []).map(r => r.section))], [rows]);

  async function addTest() {
    setNote('');
    try {
      await api('/api/lab/tests', {
        method: 'POST',
        body: {
          code: draft.code,
          nameAr: draft.nameAr,
          nameEn: draft.nameEn || null,
        unit: draft.unit || null,
          section: draft.section,
          specimenType: draft.specimenType,
          container: draft.container || null,
          turnaroundHours: Number(draft.turnaroundHours),
          priceMinor: Math.round(Number(draft.price) * 100),
        },
      });
      setAdding(false);
      setDraft({ code: '', nameAr: '', nameEn: '', section: 'CHEMISTRY', specimenType: 'BLOOD', container: '', unit: '', turnaroundHours: '24', price: '0' });
      load();
    } catch (e: any) {
      setNote(e?.message ?? 'تعذر إضافة التحليل');
    }
  }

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
      setNote(e?.message ?? 'تعذر حفظ التغيير');
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">كتالوج التحاليل</h1>
        <div className="flex items-center gap-2">
          <button onClick={() => setAdding(true)} className="rounded-xl bg-primary-600 px-3 py-2 text-sm font-extrabold text-primary-ink">
            + تحليل جديد
          </button>
          <Link href="/dashboard/lab/worklist" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</Link>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input ref={searchRef} value={q} onChange={e => setQ(e.target.value)}
          placeholder="دوّر بالاسم أو الكود"
          className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-sm" />
        <button onClick={() => setSection('')}
          className={`rounded-full px-3 py-1.5 text-xs font-bold ${section === '' ? 'bg-primary-600 text-primary-ink' : 'border border-line text-soft'}`}>
          كل الأقسام
        </button>
        {sectionCodes.map(code => (
          <button key={code} onClick={() => setSection(code)} title={code}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${section === code ? 'bg-primary-600 text-primary-ink' : 'border border-line text-soft'}`}>
            {sections[code] ?? code}
          </button>
        ))}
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
                <th className="th hidden text-right sm:table-cell">زمن النتيجة</th>
                <th className="th hidden text-right sm:table-cell">العينة</th>
                <th className="th text-right">آخر تغيير</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {shown.map(t => (
                <tr key={t.id} className="border-t border-line align-top">
                  <td className="td">
                    <div className="font-bold text-ink">{t.nameAr}</div>
                    <div className="text-[11px] text-soft" dir="ltr">{t.code}{t.nameEn ? ` · ${t.nameEn}` : ''}{t.unit ? ` · ${t.unit}` : ''}</div>
                  </td>
                  <td className="td text-xs">{sections[t.section] ?? t.section}</td>
                  <td className="td font-mono text-sm">{egp(t.priceMinor)}</td>
                  <td className="td hidden text-xs text-soft sm:table-cell">{t.turnaroundHours} س</td>
                  <td className="td hidden text-xs text-soft sm:table-cell" dir="ltr">{t.container ?? t.specimenType}</td>
                  <td className="td text-[11px] text-soft">
                    {t.lastChange
                      ? <>{FIELD[t.lastChange.field] ?? t.lastChange.field}: {t.lastChange.oldValue ?? '—'} ← {t.lastChange.newValue ?? '—'}</>
                      : 'لا يوجد تغيير بعد'}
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
          {!shown.length && <div className="py-10 text-center text-sm text-soft">لا توجد تحاليل مطابقة</div>}
        </div>
      )}

      {adding && (
        <Modal title="تحليل جديد" onClose={() => setAdding(false)} width={460}>
            <div className="grid gap-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-soft">الاسم بالعربي</span>
                <input value={draft.nameAr} onChange={e => setDraft({ ...draft, nameAr: e.target.value })} placeholder="صورة دم كاملة"
                  className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-soft">الكود</span>
                <input value={draft.code} onChange={e => setDraft({ ...draft, code: e.target.value })} placeholder="CBC" dir="ltr"
                  className="w-full rounded-xl border border-line bg-canvas px-3 py-2 font-mono text-sm" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-soft">الاسم بالإنجليزي (اختياري)</span>
                <input value={draft.nameEn} onChange={e => setDraft({ ...draft, nameEn: e.target.value })} placeholder="Complete blood count" dir="ltr"
                  className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
              </label>
              <select value={draft.section} onChange={e => setDraft({ ...draft, section: e.target.value })}
                className="rounded-xl border border-line bg-canvas px-3 py-2 text-sm">
                {(sectionCodes.length ? sectionCodes : ['CHEMISTRY']).map(code => (
                  <option key={code} value={code}>{sections[code] ?? code}</option>
                ))}
              </select>
              {/* every field is labelled above the box: a placeholder that carries the label
                  disappears the moment someone types, and two bare numbers («24» and «0») say
                  nothing about which is the price and which is the turnaround */}
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-soft">نوع العينة</span>
                  <input value={draft.specimenType} onChange={e => setDraft({ ...draft, specimenType: e.target.value })} placeholder="BLOOD" dir="ltr"
                    className="w-full rounded-xl border border-line bg-canvas px-3 py-2 font-mono text-sm" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-soft">الحاوية</span>
                  <input value={draft.container} onChange={e => setDraft({ ...draft, container: e.target.value })} placeholder="EDTA" dir="ltr"
                    className="w-full rounded-xl border border-line bg-canvas px-3 py-2 font-mono text-sm" />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-soft">الوحدة</span>
                <input value={draft.unit} onChange={e => setDraft({ ...draft, unit: e.target.value })} placeholder="mg/dL" dir="ltr"
                  className="w-full rounded-xl border border-line bg-canvas px-3 py-2 font-mono text-sm" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-soft">السعر (بالجنيه)</span>
                  <input value={draft.price} onChange={e => setDraft({ ...draft, price: e.target.value })} placeholder="0" dir="ltr"
                    className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-soft">زمن النتيجة (بالساعات)</span>
                  <input value={draft.turnaroundHours} onChange={e => setDraft({ ...draft, turnaroundHours: e.target.value })} placeholder="24" dir="ltr"
                    className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
                </label>
              </div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button onClick={() => setAdding(false)} className="rounded-xl border border-line px-3 py-2 text-xs font-bold text-soft">إلغاء</button>
              <button onClick={addTest} className="rounded-xl bg-primary-600 px-4 py-2 text-xs font-extrabold text-primary-ink">أضف</button>
            </div>
        </Modal>
      )}

      {editing && (
        <Modal title={`تعديل: ${rows?.find(r => r.id === editing)?.nameAr ?? ''}`} onClose={() => setEditing(null)} width={460}>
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
        </Modal>
      )}
    </div>
  );
}
