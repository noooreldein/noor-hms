'use client';
import { fmtTime, doctorName } from '@/lib/format';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/client';
import { StatCard } from '@/components/ui/StatCard';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { fmtDateTime } from '@/lib/dates';
import { DateText } from '@/components/Unit';

export default function PatientHome() {
  const [appts, setAppts] = useState<any[]>([]);
  const [rx, setRx] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [queue, setQueue] = useState<any>({ active: false });
  const [me, setMe] = useState<any>(null);

  useEffect(() => {
    api('/api/patient/appointments').then(r => setAppts(listOf(r))).catch(() => {});
    api('/api/patient/prescriptions').then(r => setRx(listOf(r))).catch(() => {});
    api('/api/chat/unread').then(d => setUnread(d.unread)).catch(() => {});
    api('/api/patient/me').then(setMe).catch(() => {});
    // live queue — refreshes every 5s so the position updates in real time
    const pollQueue = () => api('/api/patient/queue').then(r => setQueue(listOf(r))).catch(() => {});
    pollQueue();
    const t = setInterval(pollQueue, 5000);
    return () => clearInterval(t);
  }, []);

  const upcoming = appts.filter(a => a.status === 'SCHEDULED' && new Date(a.date) >= new Date()).slice(0, 4);

  return (
    <>
      {/* a patient who just signed in is greeted by name, not by a wave: the
          emoji also depended on a font the device may not have */}
      <h1 className="mb-6 text-xl font-extrabold">
        {me?.name ? `أهلاً، ${String(me.name).split(' ')[0]}` : 'أهلاً بيك'}
      </h1>

      {/* Live queue card */}
      {queue.active ? (
        <div className="mb-5 overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-l from-emerald-50 to-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center gap-6">
            <div className="text-center">
              <div className="text-[11px] font-bold text-emerald-700">دورك مع</div>
              <div className="text-lg font-extrabold">{doctorName(queue.appointment.doctor)}</div>
              <div className="text-[11px] text-slate-500">{queue.appointment.clinic} · {queue.appointment.specialty}</div>
            </div>
            <div className="h-12 w-px bg-emerald-200" />
            <div className="text-center">
              <div className="text-5xl font-extrabold text-emerald-600">{queue.position}</div>
              <div className="text-[11px] font-semibold text-slate-500">رقمك في الدور</div>
            </div>
            <div className="h-12 w-px bg-emerald-200" />
            <div className="grow">
              {queue.myTurn ? (
                <div className="animate-pulse text-lg font-extrabold text-emerald-700">دورك الآن! تفضل بالدخول على الدكتور ✋</div>
              ) : (
                <>
                  <div className="text-sm font-bold">قدامك <span className="text-emerald-600">{queue.ahead}</span> مريض</div>
                  <div className="mt-1 text-xs text-slate-500">
                    موعدك الساعة {fmtTime(queue.appointment.date)}
                    {queue.estimatedWaitMin > 0 && ` · انتظار تقديري ~${queue.estimatedWaitMin} دقيقة`}
                  </div>
                  {queue.servingAt && (
                    <div className="mt-1 text-xs text-slate-500">
                      المطلوب الآن: الساعة {fmtTime(queue.servingAt)}
                      {' · '}{queue.waitingNow} في الطابور اليوم
                    </div>
                  )}
                </>
              )}
            </div>
            <span className="badge bg-emerald-100 text-emerald-700">يتحدث كل 5 ثواني ●</span>
          </div>
        </div>
      ) : (
        <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
          {/* a patient who already has a visit booked is not told to book one:
              the queue is empty because they have not arrived yet, so the nudge
              points at the visit they have */}
          {upcoming.length
            ? <>مفيش دور حالي — <Link href="/patient/appointments" className="font-bold text-emerald-600">زيارتك الجاية</Link> <DateText value={upcoming[0].date} time />، وسجّل حضورك في الاستقبال لما توصل.</>
            : <>مفيش دور حالي — <Link href="/patient/doctors" className="font-bold text-emerald-600">احجز دكتور</Link> وشوف رقمك في الطابور لايف.</>}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="مواعيد قادمة" value={appts.filter(a => a.status === 'SCHEDULED').length} />
        <StatCard label="روشتاتي" value={rx.length} />
        <StatCard label="رسائل غير مقروءة" value={unread} tone={unread ? 'text-red-600' : 'text-slate-900'} />
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="card">
          <div className="card-head"><h3 className="font-bold">مواعيدي القادمة</h3>
            <Link href="/patient/appointments" className="text-xs font-bold text-emerald-600">الكل ←</Link></div>
          <div className="card-body">
            {upcoming.length ? upcoming.map(a => {
              const s = statusBadge(a.status);
              return (
                <div key={a.id} className="border-b border-slate-100 py-2.5 last:border-0">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{doctorName(a.doctor)}</span>
                    <Badge tone={s.tone} shape={s.shape}>{s.label}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">{a.clinic} · <span className="font-mono"><DateText value={a.date} time /></span></div>
                </div>
              );
            }) : <div className="py-6 text-center text-sm text-slate-500">
              لا مواعيد قادمة — <Link href="/patient/doctors" className="font-bold text-emerald-600">احجز دلوقتي</Link>
            </div>}
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h3 className="font-bold">آخر الروشتات</h3>
            <Link href="/patient/prescriptions" className="text-xs font-bold text-emerald-600">الكل ←</Link></div>
          <div className="card-body">
            {rx.slice(0, 4).map(p => (
              <div key={p.id} className="border-b border-slate-100 py-2.5 last:border-0">
                <div className="font-semibold">{p.diagnosis}</div>
                <div className="mt-0.5 text-xs text-slate-500">{doctorName(p.doctor)} · {(p.medications as any[]).length} دواء</div>
              </div>
            ))}
            {!rx.length && <div className="py-6 text-center text-sm text-slate-500">لا روشتات بعد</div>}
          </div>
        </div>
      </div>
    </>
  );
}
