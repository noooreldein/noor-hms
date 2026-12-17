'use client';
/**
 * The shelf.
 *
 * What the bench consumes, the lots on it and what is left in each. The number on the row is the sum
 * of the lot balances, and every balance is the sum of its movements — so a shelf that disagrees with
 * the storeroom can be traced to the day and the person, instead of being corrected silently.
 *
 * The lab sets its own reorder line per item; the screen says where that line is, not what the future
 * holds.
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Badge } from '@/components/ui/Badge';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { isoToDdMmYyyy, toArabicDigits } from '@/lib/format';

const CATEGORY_AR: Record<string, string> = {
  REAGENT: 'كاشف',
  CONTROL: 'محلول ضبط',
  CALIBRATOR: 'محلول معايرة',
  CONSUMABLE: 'مستهلكات',
};

const KIND_AR: Record<string, string> = {
  RECEIVED: 'استلام',
  CONSUMED: 'سحب',
  DISPOSED: 'إعدام',
  ADJUSTED: 'تعديل جرد',
};

interface Lot { id: string; lotNo: string; expiresOn: string | null; receivedOn: string; onHand: number; state?: string }
interface Supply {
  id: string; code: string; nameAr: string; category: string; unit: string; supplier: string | null;
  reorderAt: number; active: boolean; onHand: number; usableOnHand: number; expiredLots: number; soonLots: number;
  lotCount: number; nextExpiry: string | null; belowReorder: boolean; lots: Lot[];
}

export default function SuppliesPage() {
  const [data, setData] = useState<{ supplies: Supply[]; site: { name: string; numeralStyle: string } | null } | null>(null);
  const [style, setStyle] = useState('LATIN');
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ code: '', nameAr: '', category: 'REAGENT', unit: 'علبة', supplier: '', reorderAt: '' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [err, setErr] = useState('');

  const num = (n: number | string) => (style === 'ARABIC_INDIC' ? toArabicDigits(n) : String(n));
  /** dd/mm/yyyy and a 24-hour time, in the lab's numerals: a movement from last month must not
      look like this morning's. */
  const stamp = (iso: string | null | undefined) => {
    if (!iso) return '—';
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${day(iso)} ${num(hh)}:${num(mm)}`;
  };
  const day = (iso: string | null | undefined) => {
    const d = isoToDdMmYyyy(iso ?? null);
    return d === '—' ? d : style === 'ARABIC_INDIC' ? toArabicDigits(d) : d;
  };

  const load = useCallback(() => {
    api('/api/lab/supplies')
      .then((r: any) => { setData(r); setStyle(r?.site?.numeralStyle ?? 'LATIN'); })
      .catch(() => setData({ supplies: [], site: null }));
  }, []);
  useEffect(() => { load(); }, [load]);

  const openItem = useCallback((id: string) => {
    setOpenId(id);
    api(`/api/lab/supplies/${id}`).then(setDetail as any).catch(() => setDetail(null));
  }, []);

  const act = async (id: string, body: any) => {
    setErr('');
    try {
      await api(`/api/lab/supplies/${id}`, { method: 'POST', body });
      load();
      if (openId === id) openItem(id);
    } catch (e: any) { setErr(e?.message ?? 'تعذر تنفيذ الطلب'); }
  };

  const create = async () => {
    setErr('');
    try {
      await api('/api/lab/supplies', { method: 'POST', body: { ...form, reorderAt: Number(form.reorderAt) || 0 } });
      setAddOpen(false);
      setForm({ code: '', nameAr: '', category: 'REAGENT', unit: 'علبة', supplier: '', reorderAt: '' });
      load();
    } catch (e: any) { setErr(e?.message ?? 'تعذر إضافة الصنف'); }
  };

  const supplies = data?.supplies ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-ink">مخزون المعمل</h1>
          <div className="text-xs text-soft">
            {data?.site?.name ?? ''} · {arabicCount(supplies.length, COUNTS.supply)} مسجلة
          </div>
        </div>
        <div className="flex gap-2">
          <a href="/dashboard/lab/supplies/count" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">ورقة الجرد</a>
          <button onClick={() => setAddOpen(v => !v)} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink">صنف جديد</button>
        </div>
      </div>

      {err && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">{err}</div>}

      {addOpen && (
        <div className="rounded-2xl border border-line bg-surface p-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs font-bold text-soft">الكود
              <input value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink" dir="ltr" />
            </label>
            <label className="text-xs font-bold text-soft">الاسم
              <input value={form.nameAr} onChange={e => setForm(f => ({ ...f, nameAr: e.target.value }))} className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink" />
            </label>
            <label className="text-xs font-bold text-soft">النوع
              <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink">
                {Object.entries(CATEGORY_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="text-xs font-bold text-soft">الوحدة
              <input value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))} className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink" />
            </label>
            <label className="text-xs font-bold text-soft">المورد
              <input value={form.supplier} onChange={e => setForm(f => ({ ...f, supplier: e.target.value }))} className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink" />
            </label>
            <label className="text-xs font-bold text-soft">حد الطلب
              <input value={form.reorderAt} onChange={e => setForm(f => ({ ...f, reorderAt: e.target.value }))} inputMode="numeric" className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink" dir="ltr" />
            </label>
          </div>
          <div className="mt-2 flex gap-2">
            <button onClick={create} className="rounded-xl bg-primary-600 px-3 py-1.5 text-xs font-extrabold text-primary-ink">أضف</button>
            <button onClick={() => setAddOpen(false)} className="rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-soft">إلغاء</button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {supplies.map(s => (
          <button key={s.id} onClick={() => openItem(s.id)} className="w-full rounded-2xl border border-line bg-surface px-3 py-2 text-right">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-soft" dir="ltr">{s.code}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">{s.nameAr}</span>
              <span className="rounded bg-canvas px-1.5 py-0.5 text-[11px] text-soft">{CATEGORY_AR[s.category] ?? s.category}</span>
              <span className="font-mono text-sm font-extrabold text-ink">{num(s.usableOnHand)} <span className="text-[11px] font-normal text-soft">{s.unit}</span></span>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-soft">
              <span>{arabicCount(s.lotCount, COUNTS.lot)}</span>
              {s.nextExpiry && <span>أقرب انتهاء {day(s.nextExpiry)}</span>}
              {s.reorderAt > 0 && <span>حد الطلب {num(s.reorderAt)}</span>}
              {s.belowReorder && <span className="font-bold text-amber-700">وصل حد الطلب</span>}
              {!!s.expiredLots && (
                <span className="font-bold text-red-700">
                  {arabicCount(s.expiredLots, COUNTS.lot)} منتهي — {num(s.onHand - s.usableOnHand)} {s.unit} ليست من المخزون
                </span>
              )}
              {!!s.soonLots && <span className="font-bold text-amber-700">{arabicCount(s.soonLots, COUNTS.lot)} ينتهي قريب</span>}
            </div>
          </button>
        ))}
        {!supplies.length && <div className="py-8 text-center text-sm text-soft">لا توجد أصناف على الرف بعد</div>}
      </div>

      {openId && detail && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={() => setOpenId(null)}>
          <div className="max-h-[90vh] w-full max-w-[720px] overflow-auto rounded-t-2xl bg-surface p-4 sm:rounded-2xl" onClick={e => e.stopPropagation()}>
            <div className="mb-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-soft" dir="ltr">{detail.code}</span>
                <span className="text-sm font-extrabold text-ink">{detail.nameAr}</span>
              </div>
              <div className="text-[11px] text-soft">{CATEGORY_AR[detail.category] ?? detail.category} · {detail.unit}{detail.supplier ? ` · ${detail.supplier}` : ''}</div>
            </div>

            <ReceiveForm onReceive={(body: any) => act(detail.id, { action: 'receive', ...body })} unit={detail.unit} />

            <div className="mt-3 space-y-2">
              {detail.lots.map((l: any) => (
                <div key={l.id} className="rounded-xl border border-line p-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-ink" dir="ltr">{l.lotNo}</span>
                    <span className="text-soft">{l.expiresOn ? `ينتهي ${day(l.expiresOn)}` : 'من غير تاريخ انتهاء'}</span>
                    {l.state === 'EXPIRED' && <span className="font-bold text-red-700">منتهي</span>}
                    {l.state === 'SOON' && <span className="font-bold text-amber-700">ينتهي قريب</span>}
                    <span className="ms-auto font-mono font-extrabold text-ink">{num(l.onHand)} {detail.unit}</span>
                  </div>
                  <LotActions
                    unit={detail.unit}
                    onConsume={(qty: number) => act(detail.id, { action: 'consume', lotId: l.id, quantity: qty })}
                    onDispose={(qty: number, note: string) => act(detail.id, { action: 'dispose', lotId: l.id, quantity: qty, note })}
                    onAdjust={(delta: number, note: string) => act(detail.id, { action: 'adjust', lotId: l.id, delta, note })}
                  />
                  {!!l.movements?.length && (
                    <div className="mt-1 space-y-0.5 text-[10px] text-soft">
                      {l.movements.slice(0, 4).map((m: any) => (
                        <div key={m.id}>
                          {stamp(m.at)} · {KIND_AR[m.kind] ?? m.kind} {num(Math.abs(m.quantity))} · باقي {num(m.onHandAfter)}
                          {m.byName ? ` · ${m.byName}` : ''}{m.note ? ` · ${m.note}` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {!detail.lots.length && <div className="py-4 text-center text-xs text-soft">لا توجد لوطات مسجلة لهذا الصنف</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The expiry is typed, not picked from the browser's own date widget.
 *
 * A native date field renders in the browser's locale, so an Arabic-first screen showed
 * «mm/dd/yyyy» and invited a month-first entry on a field whose whole job is to be right. The field
 * here is dd/mm/yyyy, the one date format in this product, and it says so when the entry is wrong.
 */
function parseDay(input: string): string | null {
  const t = input.trim();
  if (!t) return null;
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const dmy = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const parts = iso ? [iso[1], iso[2], iso[3]] : dmy ? [dmy[3], dmy[2], dmy[1]] : null;
  if (!parts) return 'bad';
  const [y, m, d] = parts.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return 'bad';
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function ReceiveForm({ onReceive, unit }: { onReceive: (body: any) => void; unit: string }) {
  const [lotNo, setLotNo] = useState('');
  const [quantity, setQuantity] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const parsed = parseDay(expiresOn);
  const badDate = parsed === 'bad';
  return (
    <div className="rounded-xl border border-line p-2">
      <div className="mb-1 text-[11px] font-bold text-soft">استلام لوط</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <input value={lotNo} onChange={e => setLotNo(e.target.value)} placeholder="رقم اللوط" className="rounded-lg border border-line px-2 py-1.5 text-xs text-ink" dir="ltr" />
        <input value={quantity} onChange={e => setQuantity(e.target.value)} placeholder={`الكمية (${unit})`} inputMode="numeric" className="rounded-lg border border-line px-2 py-1.5 text-xs text-ink" dir="ltr" />
        <input
          value={expiresOn}
          onChange={e => setExpiresOn(e.target.value)}
          placeholder="تاريخ الانتهاء يوم/شهر/سنة"
          inputMode="numeric"
          aria-invalid={badDate || undefined}
          className={`rounded-lg border px-2 py-1.5 text-xs text-ink ${badDate ? 'border-red-400' : 'border-line'}`}
          dir="ltr"
        />
        <button
          onClick={() => {
            onReceive({ lotNo, quantity: Number(quantity) || 0, expiresOn: parsed && parsed !== 'bad' ? parsed : null });
            setLotNo(''); setQuantity(''); setExpiresOn('');
          }}
          disabled={!lotNo.trim() || !Number(quantity) || badDate}
          className="rounded-lg bg-primary-600 px-2 py-1.5 text-xs font-extrabold text-primary-ink disabled:opacity-40"
        >
          سجّل الاستلام
        </button>
      </div>
      {badDate && <div className="mt-1 text-[11px] font-bold text-red-700">التاريخ يوم/شهر/سنة — مثال 17/12/2027</div>}
    </div>
  );
}

function LotActions({ unit, onConsume, onDispose, onAdjust }: {
  unit: string;
  onConsume: (qty: number) => void;
  onDispose: (qty: number, note: string) => void;
  onAdjust: (delta: number, note: string) => void;
}) {
  const [mode, setMode] = useState<'CONSUMED' | 'DISPOSED' | 'ADJUSTED' | null>(null);
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const submit = () => {
    const n = Number(qty);
    if (!n) return;
    if (mode === 'CONSUMED') onConsume(n);
    if (mode === 'DISPOSED') onDispose(n, note);
    if (mode === 'ADJUSTED') onAdjust(n, note);
    setQty(''); setNote(''); setMode(null);
  };
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      {(['CONSUMED', 'DISPOSED', 'ADJUSTED'] as const).map(k => (
        <button key={k} onClick={() => setMode(m => (m === k ? null : k))} className="rounded-lg border border-line px-2 py-1 text-[11px] font-bold text-soft">
          {KIND_AR[k]}
        </button>
      ))}
      {mode && (
        <>
          <input value={qty} onChange={e => setQty(e.target.value)} placeholder={mode === 'ADJUSTED' ? `+ أو − (${unit})` : `الكمية (${unit})`} inputMode="numeric" className="w-24 rounded-lg border border-line px-2 py-1 text-[11px] text-ink" dir="ltr" />
          <input value={note} onChange={e => setNote(e.target.value)} placeholder={mode === 'DISPOSED' ? 'سبب الإعدام' : mode === 'ADJUSTED' ? 'سبب التعديل' : 'ملاحظة (اختياري)'} className="min-w-[120px] flex-1 rounded-lg border border-line px-2 py-1 text-[11px] text-ink" />
          <button onClick={submit} disabled={!Number(qty) || (mode === 'DISPOSED' && !note.trim())} className="rounded-lg bg-ink px-2 py-1 text-[11px] font-extrabold text-white disabled:opacity-40">سجّل</button>
        </>
      )}
    </div>
  );
}
