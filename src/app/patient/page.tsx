'use client';
import { fmtTime, doctorName } from '@/lib/format';
import { Ico } from '@/components/ui/Icon';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/client';
import { StatCard } from '@/components/ui/StatCard';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { fmtDateTime } from '@/lib/dates';
import { fmtEGP } from '@/lib/money';
import { DateText } from '@/components/Unit';

export default function PatientHome() {
  const [appts, setAppts] = useState<any[]>([]);
  const [rx, setRx] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [queue, setQueue] = useState<any>({ active: false });
  const [me, setMe] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);

  useEffect(() => {
    api('/api/patient/appointments').then(r => setAppts(listOf(r))).catch(() => {});
    api('/api/patient/prescriptions').then(r => setRx(listOf(r))).catch(() => {});
    api('/api/chat/unread').then(d => setUnread(d.unread)).catch(() => {});
    api('/api/patient/me').then(setMe).catch(() => {});
    api('/api/patient/invoices').then(r => setInvoices(listOf(r))).catch(() => {});
    // live queue — refreshes every 5s so the position updates in real time
    const pollQueue = () => api('/api/patient/queue').then(r => setQueue(listOf(r))).catch(() => {});
    pollQueue();
    const t = setInterval(pollQueue, 5000);
    return () => clearInterval(t);
  }, []);

  const upcoming = appts.filter(a => a.status === 'SCHEDULED' && new Date(a.date) >= new Date()).slice(0, 4);
  // the two things a patient actually opens the portal for: what they owe, and
  // what happened at the last visit
  const owedMinor = invoices.reduce((sum, inv) => sum + Math.max(inv.balanceMinor ?? 0, 0), 0);
  const lastVisit = appts
    .filter(a => a.status === 'COMPLETED' && new Date(a.date) <= new Date())
    .sort((a, b) => +new Date(b.date) - +new Date(a.date))[0] ?? null;

  return (
    <>
      {/* a patient who just signed in is greeted by name, not by a wave: the
          emoji also depended on a font the device may not have */}
      <h1 className="mb-6 text-xl font-extrabold">
        {me?.name ? `أهلاً، ${String(me.name).split(' ')[0]}` : 'أهلاً بك'}
      </h1>

      {/* Live queue card */}
      {queue.active ? (
        <div className="mb-5 overflow-hidden rounded-2xl border border-primary bg-gradient-to-l from-ok-fill to-line p-6 shadow-sm">
          <div className="flex flex-wrap items-center gap-6">
            <div className="text-center">
              <div className="text-[11px] font-bold text-primary-text">دورك مع</div>
              <div className="text-lg font-extrabold">{doctorName(queue.appointment.doctor)}</div>
              <div className="text-[11px] text-soft">{queue.appointment.clinic} · {queue.appointment.specialty}</div>
            </div>
            <div className="h-12 w-px bg-primary" />
            <div className="text-center">
              <div className="text-5xl font-extrabold text-primary-text">{queue.position}</div>
              <div className="text-[11px] font-semibold text-soft">رقمك في الدور</div>
            </div>
            <div className="h-12 w-px bg-primary" />
            <div className="grow">
              {queue.myTurn ? (
                <div className="animate-pulse text-lg font-extrabold text-primary-text">دورك الآن! تفضل بالدخول على الدكتور</div>
              ) : (
                <>
                  <div className="text-sm font-bold">قدامك <span className="text-primary-text">{queue.ahead}</span> مريض</div>
                  <div className="mt-1 text-xs text-soft">
                    موعدك الساعة {fmtTime(queue.appointment.date)}
                    {queue.estimatedWaitMin > 0 && ` · انتظار تقديري ~${queue.estimatedWaitMin} دقيقة`}
                  </div>
                  {queue.servingAt && (
                    <div className="mt-1 text-xs text-soft">
                      المطلوب الآن: الساعة {fmtTime(queue.servingAt)}
                      {' · '}{queue.waitingNow} في الطابور اليوم
                    </div>
                  )}
                </>
              )}
            </div>
            <span className="badge bg-primary-soft text-primary-text">يتحدث كل 5 ثواني <span className="inline-block h-1.5 w-1.5 rounded-full bg-current align-middle" /></span>
          </div>
        </div>
      ) : (
        <div className="mb-5 rounded-2xl border border-line bg-surface p-5 text-sm text-soft shadow-sm">
          {/* a patient who already has a visit booked is not told to book one:
              the queue is empty because they have not arrived yet, so the nudge
              points at the visit they have */}
          {upcoming.length
            ? <>لا يوجد دور حالي — <Link href="/patient/appointments" className="font-bold text-primary-text">زيارتك الجاية</Link> <DateText value={upcoming[0].date} time />، وسجّل حضورك في الاستقبال لما توصل.</>
            : <>لا يوجد دور حالي — <Link href="/patient/doctors" className="font-bold text-primary-text">احجز دكتور</Link> وشوف رقمك في الطابور لايف.</>}
        </div>
      )}
      {/* two lines, not a redesign: the balance and the last visit */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
          {owedMinor > 0
            ? <>عليك <b className="font-mono text-ink">{fmtEGP(owedMinor)}</b> — <Link href="/patient/invoices" className="font-bold text-primary-text">الفواتير</Link></>
            : <span className="text-soft">لا توجد مستحقات عليك ✓</span>}
        </div>
        <div className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
          {lastVisit
            ? <span className="text-soft">آخر زيارة: <DateText value={lastVisit.date} /> — {doctorName(lastVisit.doctor)}</span>
            : <span className="text-soft">لا توجد زيارات سابقة</span>}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="مواعيد قادمة" value={appts.filter(a => a.status === 'SCHEDULED').length} />
        <StatCard label="روشتاتي" value={rx.length} />
        <StatCard label="رسائل غير مقروءة" value={unread} tone={unread ? 'text-bad-ink' : 'text-ink'} />
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="card">
          <div className="card-head"><h3 className="font-bold">مواعيدي القادمة</h3>
            <Link href="/patient/appointments" className="text-xs font-bold text-primary-text">الكل ←</Link></div>
          <div className="card-body">
            {upcoming.length ? upcoming.map(a => {
              const s = statusBadge(a.status);
              return (
                <div key={a.id} className="border-b border-line py-2.5 last:border-0">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{doctorName(a.doctor)}</span>
                    <Badge tone={s.tone} shape={s.shape}>{s.label}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-soft">{a.clinic} · <span className="font-mono"><DateText value={a.date} time /></span></div>
                </div>
              );
            }) : <div className="py-6 text-center text-sm text-soft">
              لا مواعيد قادمة — <Link href="/patient/doctors" className="font-bold text-primary-text">احجز دلوقتي</Link>
            </div>}
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h3 className="font-bold">آخر الروشتات</h3>
            <Link href="/patient/prescriptions" className="text-xs font-bold text-primary-text">الكل ←</Link></div>
          <div className="card-body">
            {rx.slice(0, 4).map(p => (
              <div key={p.id} className="border-b border-line py-2.5 last:border-0">
                <div className="font-semibold">{p.diagnosis}</div>
                <div className="mt-0.5 text-xs text-soft">{doctorName(p.doctor)} · {(p.medications as any[]).length} دواء</div>
              </div>
            ))}
            {!rx.length && <div className="py-6 text-center text-sm text-soft">لا روشتات بعد</div>}
          </div>
        </div>
      </div>
    </>
  );
}
