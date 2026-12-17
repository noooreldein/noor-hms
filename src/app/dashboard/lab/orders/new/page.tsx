'use client';
/**
 * Placing an order.
 *
 * The desk starts with the patient, adds tests or a package, and sees the price before
 * anything is saved — the price is copied onto the line at that moment, so what the patient
 * was told is what the bill says. Home collection is part of the order because the sample's
 * journey starts there.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Phone } from '@/components/Phone';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';
import { DateField } from '@/components/ui/DateField';
import { amountRun } from '@/lib/money';

interface Patient { id: string; name: string; phone: string }
interface Test { id: string; code: string; nameAr: string; nameEn: string | null; unit: string | null; section: string; priceMinor: number }
interface Doctor { id: string; name: string; specialty: string }
interface Pkg { id: string; nameAr: string; priceMinor: number; tests: { id: string; nameAr: string }[]; listTotal: number }

// one formatter for money: a hand-built string rounds, and a rounded price is a wrong price
const egp = (minor: number) => amountRun(minor);

/** The collection windows a lab sells. A visit has a window, not a minute: the route is built from them. */
const WINDOWS: { startHour: number; endHour: number; label: string }[] = [
  // labels are words, not «9 – 11»: a dash between two numbers is exactly what bidi reorders,
  // and «من ٩ إلى ١١ ص» is how an Egyptian receptionist says it anyway
  { startHour: 9, endHour: 11, label: 'من ٩ إلى ١١ ص' },
  { startHour: 11, endHour: 13, label: 'من ١١ إلى ١ م' },
  { startHour: 13, endHour: 15, label: 'من ١ إلى ٣ م' },
  { startHour: 15, endHour: 17, label: 'من ٣ إلى ٥ م' },
];

/** The chosen day plus a window, as the two instants the order stores. */
function windowInstants(dayIso: string, startHour: number, endHour: number) {
  if (!dayIso) return null;
  const [y, m, d] = dayIso.split('-').map(Number);
  if (!y || !m || !d) return null;
  return {
    start: new Date(y, m - 1, d, startHour, 0, 0).toISOString(),
    end: new Date(y, m - 1, d, endHour, 0, 0).toISOString(),
  };
}

export default function NewOrderPage() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Patient[]>([]);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [tests, setTests] = useState<Test[]>([]);
  const [packages, setPackages] = useState<Pkg[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [doctorId, setDoctorId] = useState('');
  const [homeFee, setHomeFee] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pkgId, setPkgId] = useState<string>('');
  const [priority, setPriority] = useState<'ROUTINE' | 'URGENT' | 'STAT'>('ROUTINE');
  const [home, setHome] = useState(false);
  const [address, setAddress] = useState('');
  const [day, setDay] = useState('');
  const [windowIndex, setWindowIndex] = useState(0);
  const [filter, setFilter] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [placed, setPlaced] = useState<any>(null);

  useEffect(() => {
    api('/api/lab/tests').then((res: any) => setTests(res?.tests ?? [])).catch(() => {});
    api('/api/lab/packages').then((res: any) => {
      setPackages(res?.packages ?? []);
      setHomeFee(Number(res?.homeCollectionFeeMinor ?? 0));
    }).catch(() => {});
    api('/api/doctors').then((res: any) => setDoctors(res?.items ?? res ?? [])).catch(() => {});
  }, []);

  const search = useCallback((text: string) => {
    setQ(text);
    if (text.trim().length < 2) { setFound([]); return; }
    api(`/api/patients?q=${encodeURIComponent(text.trim())}`)
      .then((res: any) => setFound((res?.items ?? res ?? []).slice(0, 8)))
      .catch(() => setFound([]));
  }, []);

  const chosenPkg = packages.find(p => p.id === pkgId) ?? null;
  const chosenTests = tests.filter(t => picked.has(t.id));
  const testsTotal = chosenPkg
    ? chosenPkg.priceMinor
    : chosenTests.reduce((sum, t) => sum + t.priceMinor, 0);
  const visitFee = home ? homeFee : 0;
  const total = testsTotal + visitFee;

  const shownTests = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return tests;
    return tests.filter(t => t.nameAr.includes(filter.trim()) || (t.nameEn ?? '').toLowerCase().includes(needle) || t.code.toLowerCase().includes(needle));
  }, [tests, filter]);

  async function place() {
    if (!patient) { setNote('اختار المريض الأول'); return; }
    if (!picked.size && !pkgId) { setNote('اختار تحليل أو باقة'); return; }
    setSaving(true);
    setNote('');
    try {
      const order = await api<any>('/api/lab/orders', {
        method: 'POST',
        body: {
          patientId: patient.id,
          testIds: [...picked],
          packageId: pkgId || null,
          priority,
          orderingDoctorId: doctorId || null,
          homeCollection: home,
          homeAddress: home ? address : null,
          homeSlotAt: home ? windowInstants(day, WINDOWS[windowIndex].startHour, WINDOWS[windowIndex].endHour)?.start ?? null : null,
          homeSlotEndAt: home ? windowInstants(day, WINDOWS[windowIndex].startHour, WINDOWS[windowIndex].endHour)?.end ?? null : null,
        },
      });
      setPlaced(order);
    } catch (e: any) {
      setNote(e?.message ?? 'تعذر حفظ الطلب');
    } finally {
      setSaving(false);
    }
  }

  if (placed) {
    return (
      <div className="mx-auto max-w-xl">
        <div className="rounded-2xl border border-line bg-surface p-5">
          <div className="text-sm font-extrabold text-ok-ink">تم تسجيل الطلب</div>
          <div className="mt-2 text-xs text-soft">
            رقم التقرير: <span className="font-mono font-bold text-ink">{placed.reportNo}</span>
            {' · '}الإجمالي: <span className="font-mono font-bold text-ink">{egp(placed.totalMinor)}</span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/dashboard/lab/worklist" className="rounded-xl bg-primary-600 px-4 py-2 text-xs font-extrabold text-primary-ink">
              روح لشغل المعمل واسحب الباركود
            </Link>
            <button onClick={() => { setPlaced(null); setPicked(new Set()); setPkgId(''); setPatient(null); setQ(''); }}
              className="rounded-xl border border-line px-4 py-2 text-xs font-bold text-ink">
              طلب آخر
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-xl font-extrabold">طلب تحاليل</h1>
        <Link href="/dashboard/lab/worklist" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</Link>
      </div>
      {note && <div className="mb-3 rounded-xl bg-bad-fill px-3 py-2 text-xs font-bold text-bad-ink">{note}</div>}

      <div className="mb-3 rounded-2xl border border-line bg-surface p-3">
        <label className="mb-1 block text-xs font-bold text-soft">المريض</label>
        {patient ? (
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-ink">{patient.name} <Phone className="ms-2 font-mono text-xs text-soft" value={patient.phone} /></div>
            <button onClick={() => { setPatient(null); setQ(''); setFound([]); }} className="text-xs font-bold text-soft underline">تغيير</button>
          </div>
        ) : (
          <>
            <input value={q} onChange={e => search(e.target.value)} placeholder="اسم المريض أو رقمه"
              className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
            {found.length > 0 && (
              <div className="mt-2 divide-y divide-line rounded-xl border border-line">
                {found.map(p => (
                  <button key={p.id} onClick={() => { setPatient(p); setFound([]); }}
                    className="flex w-full items-center justify-between px-3 py-2 text-right hover:bg-primary-50">
                    <span className="text-sm text-ink">{p.name}</span>
                    <Phone className="font-mono text-xs text-soft" value={p.phone} />
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="mb-3 rounded-2xl border border-line bg-surface p-3">
        <label className="mb-1 block text-xs font-bold text-soft">الطبيب المحوّل (اختياري)</label>
        <select value={doctorId} onChange={e => setDoctorId(e.target.value)}
          className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm">
          <option value="">بدون طبيب — جايب العينة بنفسه</option>
          {doctors.map(d => (
            <option key={d.id} value={d.id}>{d.name}{d.specialty ? ` — ${d.specialty}` : ''}</option>
          ))}
        </select>
      </div>

      {packages.length > 0 && (
        <div className="mb-3 rounded-2xl border border-line bg-surface p-3">
          <div className="mb-1 text-xs font-bold text-soft">باقة (سعر واحد)</div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => { setPkgId(''); }}
              className={`rounded-full px-3 py-1.5 text-xs font-bold ${pkgId === '' ? 'bg-primary-600 text-primary-ink' : 'border border-line text-soft'}`}>
              بدون باقة
            </button>
            {packages.map(p => (
              <button key={p.id} onClick={() => { setPkgId(p.id); setPicked(new Set(p.tests.map(t => t.id))); }}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${pkgId === p.id ? 'bg-primary-600 text-primary-ink' : 'border border-line text-soft'}`}>
                {p.nameAr} · {egp(p.priceMinor)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mb-3 rounded-2xl border border-line bg-surface p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="دوّر على تحليل"
            className="min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
          <div className="flex gap-1">
            {(['ROUTINE', 'URGENT', 'STAT'] as const).map(p => (
              <button key={p} onClick={() => setPriority(p)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${priority === p ? 'bg-primary-600 text-primary-ink' : 'border border-line text-soft'}`}>
                {p === 'ROUTINE' ? 'عادي' : p === 'URGENT' ? 'عاجل' : 'عاجل جداً'}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-72 overflow-y-auto rounded-xl border border-line">
          {shownTests.map(t => (
            <label key={t.id} className="flex cursor-pointer items-center gap-2 border-b border-line px-3 py-2 last:border-b-0 hover:bg-primary-50">
              {/* the box sits on the leading edge, against the name it selects: a box on the far
                  side of the row makes the eye cross the whole row to pair it with its test */}
              <input type="checkbox" checked={picked.has(t.id)} disabled={Boolean(pkgId)}
                onChange={e => setPicked(prev => {
                  const next = new Set(prev);
                  e.target.checked ? next.add(t.id) : next.delete(t.id);
                  return next;
                })} className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-ink">{t.nameAr}</span>
                {/* the block stays in the page's RTL flow so the line sits under the name on the
                    same edge; one inline LTR run inside it keeps the code before its unit, because
                    an RTL line splits two LTR runs around a neutral separator and reverses them */}
                <span className="block text-[11px] text-soft">
                  <span dir="ltr">{t.code}{t.unit ? ` · ${t.unit}` : ''}</span>
                </span>
              </span>
              <span className="shrink-0 font-mono text-xs text-soft">{egp(t.priceMinor)}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="mb-3 rounded-2xl border border-line bg-surface p-3">
        <label className="flex items-center gap-2 text-sm font-bold text-ink">
          <input type="checkbox" checked={home} onChange={e => setHome(e.target.checked)} className="h-4 w-4" />
          سحب من المنزل
        </label>
        {home && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <input value={address} onChange={e => setAddress(e.target.value)} placeholder="العنوان"
              className="rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
            <DateField value={day} onChange={setDay} />
            <div className="flex flex-wrap gap-1 sm:col-span-2">
              {WINDOWS.map((w, i) => (
                <button key={w.label} type="button" onClick={() => setWindowIndex(i)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold ${windowIndex === i ? 'bg-primary-600 text-primary-ink' : 'border border-line text-soft'}`}>
                  {w.label}
                </button>
              ))}
            </div>
            <div className="text-[11px] text-soft sm:col-span-2">
              {homeFee > 0
                ? <>زيارة المنزل: <span className="font-mono font-bold text-ink">{egp(homeFee)}</span> — محسوبة في الإجمالي تحت</>
                : 'لا يحتسب المعمل رسوماً على الزيارة المنزلية'}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-3">
        <div className="text-sm">
          <span className="text-soft">الإجمالي: </span>
          <span className="font-mono text-base font-extrabold text-ink">{egp(total)}</span>
          {chosenPkg && <span className="ms-2 text-[11px] text-soft">باقة بدل {egp(chosenPkg.listTotal)}</span>}
          {visitFee > 0 && <span className="ms-2 text-[11px] text-soft">منها زيارة منزل {egp(visitFee)}</span>}
        </div>
        <button onClick={place} disabled={saving}
          className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink disabled:opacity-50">
          {saving ? 'بيتحفظ...' : 'سجّل الطلب'}
        </button>
      </div>
    </div>
  );
}
