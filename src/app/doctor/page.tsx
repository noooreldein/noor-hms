'use client';
/**
 * The referring doctor's orders.
 *
 * Only what this doctor sent. The report column says whether a report is out, not what is in it:
 * a result that has not been released has no values anywhere in this screen.
 */
import { useCallback, useEffect, useState } from 'react';
import { Ref } from '@/components/Ref';
import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { isoToDdMmYyyy, toArabicDigits } from '@/lib/format';
import { PersonName } from '@/components/PersonName';

const STATUS_AR: Record<string, string> = {
  ORDERED: 'بانتظار العينة',
  COLLECTED: 'تم سحب العينة',
  IN_LAB: 'في المعمل',
  IN_PROGRESS: 'شغال عليه',
  RESULTED: 'كُتبت النتيجة',
  AUTHORISED: 'معتمدة',
  RELEASED: 'خرج التقرير',
  CANCELLED: 'ملغي',
};

/** State carried by shape as well as tint, so a scan does not depend on colour. */
const STATE_SHAPE: Record<string, { tone: 'gray' | 'amber' | 'green'; shape: 'pill' | 'outline' }> = {
  ORDERED: { tone: 'gray', shape: 'outline' },
  COLLECTED: { tone: 'amber', shape: 'outline' },
  IN_LAB: { tone: 'amber', shape: 'pill' },
  IN_PROGRESS: { tone: 'amber', shape: 'pill' },
  RESULTED: { tone: 'amber', shape: 'pill' },
  AUTHORISED: { tone: 'green', shape: 'outline' },
  RELEASED: { tone: 'green', shape: 'pill' },
};

export default function DoctorOrdersPage() {
  const [data, setData] = useState<any>(null);
  const style = data?.site?.numeralStyle ?? 'LATIN';
  const num = (n: number | string) => (style === 'ARABIC_INDIC' ? toArabicDigits(n) : String(n));
  const day = (iso: string) => {
    const d = isoToDdMmYyyy(iso);
    return style === 'ARABIC_INDIC' ? toArabicDigits(d) : d;
  };
  const load = useCallback(() => {
    fetch('/api/doctor/orders').then(r => r.json()).then(setData).catch(() => setData({ orders: [] }));
  }, []);
  useEffect(() => { load(); }, [load]);
  const logout = async () => { await fetch('/api/doctor/auth/logout', { method: 'POST' }); location.href = '/doctor/login'; };

  const orders = data?.orders ?? [];
  const patients = data?.patients ?? [];
  const catalogue = data?.catalogue ?? [];

  return (
    <div className="mx-auto max-w-[900px] space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-ink">طلباتي في المعمل</h1>
          <div className="text-xs text-soft">{data?.doctor?.name ?? ''} · {data?.site?.name ?? ''} · {arabicCount(orders.length, COUNTS.order)}</div>
        </div>
        <button onClick={logout} className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">خروج</button>
      </div>

      <NewOrder patients={patients} catalogue={catalogue} onPlaced={load} />

      <div className="space-y-2">
        {orders.map((o: any) => (
          <Link key={o.id} href={`/doctor/orders/${o.id}`} className="block rounded-2xl border border-line bg-surface px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <Ref value={o.reportNo ? `#${o.reportNo}` : '—'} className="font-mono text-xs text-soft" />
              <PersonName name={o.patient?.name} className="min-w-0 flex-1 text-sm font-bold text-ink" />
              <Badge
                tone={o.released ? 'green' : STATE_SHAPE[o.status]?.tone ?? 'gray'}
                shape={o.released ? 'pill' : STATE_SHAPE[o.status]?.shape ?? 'outline'}
              >
                {o.released ? 'خرج التقرير' : STATUS_AR[o.status] ?? o.status}
              </Badge>
              <span className="text-xs text-soft">{day(o.orderedAt)}</span>
            </div>
            <div
              className="mt-1 text-[11px] text-soft [text-wrap:balance]"
              /* The list of tests wraps at 390, and a name that wraps so its last word sits alone slows a
                 doctor scanning a column. `text-wrap: balance` evens the lines instead of filling the first
                 one and dropping the remainder: «هرمون الغدة / الدرقية» becomes «هرمون / الغدة الدرقية». */
            >{arabicCount(o.tests.length, COUNTS.test)} · {o.tests.join(' · ')}</div>
          </Link>
        ))}
        {!orders.length && <div className="py-8 text-center text-sm text-soft">لا توجد طلبات بعد</div>}
      </div>
    </div>
  );
}

/**
 * A new request for one of the doctor's own patients.
 *
 * The patient list is the patients this doctor has sent before — the lab's scope is the doctor's
 * own, and a referring doctor does not get the clinic's whole patient list to browse.
 */
function NewOrder({ patients, catalogue, onPlaced }: { patients: any[]; catalogue: any[]; onPlaced: () => void }) {
  const [open, setOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const submit = async () => {
    setErr('');
    const res = await fetch('/api/doctor/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patientId, testIds: picked }),
    });
    if (!res.ok) { setErr((await res.json().catch(() => ({}))).error ?? 'تعذر إرسال الطلب'); return; }
    setPicked([]); setPatientId(''); setOpen(false); onPlaced();
  };
  return (
    <div className="rounded-2xl border border-line bg-surface">
      <button onClick={() => setOpen(v => !v)} className="flex w-full items-center gap-2 px-3 py-2 text-sm font-extrabold text-ink">
        <span className="text-soft">{open ? '−' : '+'}</span>
        <span>طلب تحاليل لمريض من مرضاك</span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-line p-3">
          {!patients.length && <div className="text-xs text-soft">لا يوجد مرضى مسجلون لك في هذا المعمل بعد.</div>}
          <select value={patientId} onChange={e => setPatientId(e.target.value)} className="w-full rounded-lg border border-line px-2 py-1.5 text-sm text-ink">
            <option value="">اختار المريض</option>
            {patients.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <div className="max-h-40 overflow-auto rounded-lg border border-line p-2">
            {catalogue.map((t: any) => (
              <label key={t.id} className="flex items-center gap-2 py-0.5 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={picked.includes(t.id)}
                  onChange={e => setPicked(p => (e.target.checked ? [...p, t.id] : p.filter(x => x !== t.id)))}
                />
                <span>{t.nameAr}</span>
                {t.container && <span className="font-mono text-[10px] text-soft" dir="ltr">{t.container}</span>}
              </label>
            ))}
          </div>
          {err && <div className="text-xs font-bold text-red-700">{err}</div>}
          <button onClick={submit} disabled={!patientId || !picked.length} className="rounded-xl bg-primary-600 px-3 py-1.5 text-xs font-extrabold text-primary-ink disabled:opacity-40">
            ابعت الطلب
          </button>
        </div>
      )}
    </div>
  );
}
