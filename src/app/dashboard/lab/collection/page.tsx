'use client';
/**
 * Home collection.
 *
 * The desk's view of the day's visits: who is going where, in what order, and what happened at the
 * door. A visit is a window, not a minute, and the route sheet is what the collector carries — it
 * names the tubes, never a test's value, because the sheet leaves the lab.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';
import { DateField } from '@/components/ui/DateField';
import { Modal } from '@/components/ui/Modal';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { PersonName } from '@/components/PersonName';

interface Visit {
  id: string;
  status: string;
  statusLabel: string;
  windowStart: string;
  windowEnd: string;
  address: string;
  phone: string | null;
  patient: { id: string; name: string; phone: string };
  collectorName: string | null;
  routeOrder: number | null;
  order: { id: string; reportNo: number | null; priority: string; status: string; tubes: string[]; barcodes: { barcode: string; container: string | null }[]; tests: number };
}

/**
 * The badge is a quiet chip; the verbs are the only solid controls on the row.
 *
 * Two teal pills of the same weight read as two buttons, and the one that says where the visit is
 * looked like the one that moves it.
 */
const TONE: Record<string, string> = {
  REQUESTED: 'border border-line text-soft',
  ASSIGNED: 'border border-line text-soft',
  COLLECTED: 'border border-ok text-ok-ink',
  RECEIVED: 'border border-ok text-ok-ink',
  MISSED: 'border border-bad text-bad-ink',
};

const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export default function CollectionPage() {
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState<Visit | null>(null);
  const [collector, setCollector] = useState('');
  const [routeOrder, setRouteOrder] = useState('');
  const [missing, setMissing] = useState<Visit | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(() => {
    api(`/api/lab/collection?day=${day}`)
      .then((res: any) => setVisits(res?.visits ?? []))
      .catch(() => setVisits([]));
  }, [day]);

  useEffect(() => { load(); }, [load]);

  async function move(v: Visit, action: string, extra: Record<string, unknown> = {}) {
    setError('');
    try {
      await api(`/api/lab/collection/${v.id}`, { method: 'PATCH', body: { action, ...extra } });
      setAssigning(null);
      setMissing(null);
      load();
    } catch (e: any) {
      setError(e?.message ?? 'تعذر تسجيل الحركة');
    }
  }

  const byCollector = useMemo(() => {
    const map = new Map<string, Visit[]>();
    for (const v of visits ?? []) {
      const key = v.collectorName ?? 'غير مسندة';
      map.set(key, [...(map.get(key) ?? []), v]);
    }
    return [...map.entries()];
  }, [visits]);

  // one tile per status, in the order a visit moves: the tiles partition the rows below them
  // exactly, so the numbers can never disagree with what is on the screen
  const counts = useMemo(() => {
    const list = visits ?? [];
    const of = (status: string) => list.filter(v => v.status === status).length;
    return [
      ['مطلوبة', of('REQUESTED')],
      ['مع الفني', of('ASSIGNED')],
      ['تم السحب', of('COLLECTED')],
      ['وصلت المعمل', of('RECEIVED')],
      ['فاتت', of('MISSED')],
    ] as [string, number][];
  }, [visits]);

  const total = visits?.length ?? 0;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">السحب من المنزل</h1>
        <div className="flex items-center gap-2">
          <div className="w-40"><DateField value={day} onChange={setDay} /></div>
          <a href={`/dashboard/lab/collection/labels?day=${day}`} target="_blank" rel="noreferrer"
            className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">ملصقات الأنابيب</a>
          <a href={`/dashboard/lab/collection/route?day=${day}`} target="_blank" rel="noreferrer"
            className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">ورقة التوزيع</a>
        </div>
      </div>

      {error && <div className="mb-3 rounded-xl bg-bad-fill px-3 py-2 text-xs font-bold text-bad-ink">{error}</div>}

      {/* one set of chips, «الكل» first with its own count: the total was a card beside a chip
          row that said the same number twice */}
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-primary-600 px-3 py-1.5 font-bold text-primary-ink">
          الكل · {arabicCount(total, COUNTS.visit)}
        </span>
        {counts.map(([label, value]) => (
          <span key={label} className="rounded-full border border-line px-3 py-1.5 font-bold text-soft">
            {label} · <span className="font-mono">{value}</span>
          </span>
        ))}
      </div>

      {visits === null && <div className="rounded-2xl border border-line bg-surface px-3 py-8 text-center text-sm text-soft">بيحمّل…</div>}
      {visits && !visits.length && (
        <div className="rounded-2xl border border-line bg-surface px-3 py-10 text-center text-sm text-soft">
          لا توجد زيارات منزلية في هذا اليوم
        </div>
      )}

      {byCollector.map(([name, list]) => (
        <div key={name} className="mb-3 rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <div className="text-sm font-extrabold text-ink">{name}</div>
            <div className="flex items-center gap-2 text-[11px] text-soft">
              <span>{arabicCount(list.length, COUNTS.visit)}</span>
              <a href={`/dashboard/lab/collection/route?day=${day}&collector=${encodeURIComponent(name === 'غير مسندة' ? '' : name)}`}
                target="_blank" rel="noreferrer" className="rounded-lg border border-line px-2 py-1 font-bold text-soft">
                ورقة توزيعه
              </a>
            </div>
          </div>
          <div className="divide-y divide-line">
            {list.map(v => (
              <div key={v.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                {v.routeOrder != null && (
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary-600 font-mono text-[11px] font-extrabold text-primary-ink">
                    {v.routeOrder}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-ink"><PersonName name={v.patient.name} /></div>
                  <div className="text-[11px] text-soft">
                    من <span className="font-mono">{hhmm(v.windowStart)}</span> إلى <span className="font-mono">{hhmm(v.windowEnd)}</span>
                    {' · '}{v.address}
                    {' · '}تقرير <span className="font-mono">{v.order.reportNo ?? '—'}</span>
                    {' · '}{v.order.tubes.join(' / ') || '—'}
                  </div>
                </div>
                {/* the badge says where the visit is; the buttons say what can be done next.
                    The same slot must not be a status on one row and an action on the next. */}
                <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${TONE[v.status] ?? 'border border-line text-soft'}`}>
                  {v.statusLabel}
                </span>
                <div className="flex shrink-0 gap-1">
                  {v.status === 'REQUESTED' && (
                    <button onClick={() => { setAssigning(v); setCollector(''); setRouteOrder(String(list.length + 1)); }}
                      className="rounded-xl border border-line px-2 py-1 text-[11px] font-bold text-ink">إسناد</button>
                  )}
                  {v.status === 'ASSIGNED' && (
                    <>
                      <button onClick={() => move(v, 'collect')}
                        className="rounded-xl bg-primary-600 px-2 py-1 text-[11px] font-bold text-primary-ink">سجّل السحب</button>
                      <button onClick={() => setMissing(v)}
                        className="rounded-xl border border-line px-2 py-1 text-[11px] font-bold text-soft">فاتت</button>
                    </>
                  )}
                  {v.status === 'COLLECTED' && (
                    <button onClick={() => move(v, 'receive')}
                      className="rounded-xl bg-primary-600 px-2 py-1 text-[11px] font-bold text-primary-ink">سلّم للمعمل</button>
                  )}
                  {v.status === 'MISSED' && (
                    <button onClick={() => move(v, 'reopen')}
                      className="rounded-xl border border-line px-2 py-1 text-[11px] font-bold text-ink">إعادة فتح</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {assigning && (
        <Modal title={`إسناد زيارة — ${assigning.patient.name}`} onClose={() => setAssigning(null)} width={440}>
          <div className="grid gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold text-soft">المسؤول عن السحب</span>
              <input value={collector} onChange={e => setCollector(e.target.value)} placeholder="اسم فني السحب"
                className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold text-soft">ترتيب المحطة في الطريق</span>
              <input value={routeOrder} onChange={e => setRouteOrder(e.target.value)} dir="ltr"
                className="w-24 rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
            </label>
            <button onClick={() => move(assigning, 'assign', { collectorName: collector, routeOrder: routeOrder ? Number(routeOrder) : null })}
              className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink">أسند</button>
          </div>
        </Modal>
      )}

      {missing && (
        <Modal title={`زيارة فاتت — ${missing.patient.name}`} onClose={() => setMissing(null)} width={440}>
          <div className="grid gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold text-soft">السبب</span>
              <input value={reason} onChange={e => setReason(e.target.value)} placeholder="لا يوجد أحد في المنزل، العنوان غير صحيح…"
                className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
            </label>
            <button onClick={() => move(missing, 'miss', { reason })}
              className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink">سجّل</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
