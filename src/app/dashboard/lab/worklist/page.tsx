'use client';
/**
 * The bench worklist.
 *
 * A technician's day starts here with a barcode in their hand, not a menu. The
 * barcode field takes focus the moment the page opens, so a scan lands in it
 * without a click; typing the number and pressing Enter does the same thing.
 * Everything below is one sample per row, filtered to the section they work in,
 * urgent first and oldest first inside that.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, listOf } from '@/lib/client';
import { Badge } from '@/components/ui/Badge';

interface Row {
  orderId: string;
  orderLineId: string;
  patientName: string;
  testName: string;
  section: string;
  priority: 'STAT' | 'URGENT' | 'ROUTINE' | string;
  status: string;
  orderedAt: string;
  barcode: string | null;
  resultId: string | null;
  critical: boolean;
}

const PRIORITY: Record<string, { tone: 'red' | 'amber' | 'gray'; label: string }> = {
  STAT: { tone: 'red', label: 'عاجل جداً' },
  URGENT: { tone: 'amber', label: 'عاجل' },
  ROUTINE: { tone: 'gray', label: 'عادي' },
};

const STATUS_LABEL: Record<string, string> = {
  ORDERED: 'مستني العينة',
  COLLECTED: 'العينة اتسحبت',
  IN_PROGRESS: 'شغال عليه',
  RESULTED: 'النتيجة اتكتبت',
  AUTHORISED: 'معتمدة',
  RELEASED: 'اترفعت للمريض',
};

/** How long it has been waiting, in the words someone says out loud. */
function waited(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} د`;
  const h = Math.floor(mins / 60);
  return `${h} س ${mins % 60} د`;
}

export default function WorklistPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [section, setSection] = useState<string>('');
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [code, setCode] = useState('');
  const [sectionNames, setSectionNames] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const scanRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    const qs = section ? `?section=${encodeURIComponent(section)}` : '';
    api(`/api/lab/worklist${qs}`)
      .then(res => setRows((res as any)?.rows ?? listOf<Row>(res)))
      .catch(() => setRows([]));
  }, [section]);

  useEffect(() => { load(); }, [load]);

  // The bench says «كيمياء», the instrument says CHEMISTRY: both are true, and the
  // chip shows the lab's own word with the code underneath for the people who need it.
  useEffect(() => {
    api('/api/lab/sections')
      .then(res => {
        const list = (res as any)?.sections ?? listOf<{ code: string; nameAr: string }>(res);
        setSectionNames(Object.fromEntries(list.map((x: { code: string; nameAr: string }) => [x.code, x.nameAr])));
      })
      .catch(() => {});
  }, []);

  // a worklist that never refreshes is a worklist that lies about the bench
  useEffect(() => {
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => { scanRef.current?.focus(); }, []);

  const sections = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of rows ?? []) seen.set(r.section, (seen.get(r.section) ?? 0) + 1);
    return [...seen.entries()];
  }, [rows]);

  const shown = useMemo(
    () => (rows ?? []).filter(r => !urgentOnly || r.priority === 'STAT' || r.priority === 'URGENT'),
    [rows, urgentOnly],
  );

  function openScan(e: React.FormEvent) {
    e.preventDefault();
    const barcode = code.trim().toUpperCase();
    if (!barcode) return;
    setError('');
    router.push(`/dashboard/lab/entry/${encodeURIComponent(barcode)}`);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold">شغل المعمل</h1>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/lab/critical"
            className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-ink hover:bg-primary-50">
            القيم الحرجة
          </Link>
          <Link href="/dashboard/lab/sections"
            className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft hover:bg-primary-50">
            الأقسام
          </Link>
          <button onClick={load} className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">
            تحديث
          </button>
        </div>
      </div>

      {/* The barcode field is the front door: focused, big, and it takes a scan. */}
      <form onSubmit={openScan} className="mb-4 rounded-2xl border border-line bg-surface p-3">
        <label htmlFor="barcode" className="mb-1.5 block text-xs font-bold text-soft">
          امسح باركود العينة أو اكتبه واضغط Enter
        </label>
        <div className="flex gap-2">
          <input
            id="barcode"
            ref={scanRef}
            value={code}
            onChange={e => setCode(e.target.value)}
            placeholder="SP-000000"
            autoComplete="off"
            dir="ltr"
            className="min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 py-2.5 font-mono text-base tracking-wider text-ink focus:border-primary-600 focus:outline-none"
          />
          <button type="submit" className="btn-primary btn-sm shrink-0 px-4">افتح</button>
        </div>
        {error && <div className="mt-2 text-xs font-bold text-bad-ink">{error}</div>}
      </form>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button onClick={() => setSection('')}
          className={`rounded-full px-3 py-1.5 text-xs font-bold ${section === '' ? 'bg-primary-600 text-primary-ink' : 'border border-line text-soft'}`}>
          كل الأقسام
        </button>
        {sections.map(([name, count]) => (
          <button key={name} onClick={() => setSection(name)} title={name}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${section === name ? 'bg-primary-600 text-primary-ink' : 'border border-line text-soft'}`}>
            {sectionNames[name] ?? name} <span className="opacity-70">{count}</span>
          </button>
        ))}
        <button onClick={() => setUrgentOnly(v => !v)}
          className={`rounded-full px-3 py-1.5 text-xs font-bold ${urgentOnly ? 'bg-bad-fill text-bad-ink' : 'border border-line text-soft'}`}>
          العاجل بس
        </button>
      </div>

      {rows === null ? (
        <div className="text-sm text-soft">جاري التحميل...</div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="th text-right">المريض</th>
                <th className="th text-right">التحليل</th>
                <th className="th text-right">الأولوية</th>
                <th className="th hidden text-right sm:table-cell">الحالة</th>
                <th className="th hidden text-right sm:table-cell">مستني</th>
                <th className="th hidden text-right sm:table-cell">الباركود</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(r => {
                const p = PRIORITY[r.priority] ?? PRIORITY.ROUTINE;
                return (
                  <tr key={r.orderLineId}
                    onClick={() => { if (r.barcode) router.push(`/dashboard/lab/entry/${encodeURIComponent(r.barcode)}`); }}
                    className={`border-t border-line hover:bg-primary-50/60 ${r.barcode ? 'cursor-pointer' : ''}`}>
                    <td className="td font-bold">{r.patientName}</td>
                    <td className="td">
                      {r.testName}
                      <span className="ms-1 hidden text-xs text-soft sm:inline">{r.section}</span>
                      {/* the phone drops the status column, so the status travels with the
                          test name: a collected sample and one waiting for a redraw look
                          the same otherwise, and they are not the same job */}
                      <span className="mt-0.5 block text-[11px] text-soft sm:hidden">
                        {STATUS_LABEL[r.status] ?? r.status}
                        {r.barcode && <> · <span dir="ltr" className="select-all whitespace-nowrap font-mono">{r.barcode}</span></>}
                      </span>
                    </td>
                    <td className="td">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge tone={p.tone} shape={p.tone === 'gray' ? 'text' : 'outline'}>{p.label}</Badge>
                        {r.critical && <Badge tone="red" shape="pill">قيمة حرجة</Badge>}
                      </div>
                    </td>
                    <td className="td hidden text-xs text-soft sm:table-cell">{STATUS_LABEL[r.status] ?? r.status}</td>
                    <td className="td hidden text-xs text-soft sm:table-cell">{waited(r.orderedAt)}</td>
                    <td className="td hidden sm:table-cell">
                      {r.barcode ? (
                        <Link href={`/dashboard/lab/entry/${encodeURIComponent(r.barcode)}`}
                          className="select-all font-mono text-xs text-primary-text underline" dir="ltr">
                          {r.barcode}
                        </Link>
                      ) : <span className="text-xs text-soft">لسه مفيش عينة</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!shown.length && <div className="py-10 text-center text-sm text-soft">مفيش شغل في القسم ده دلوقتي</div>}
        </div>
      )}
    </div>
  );
}
