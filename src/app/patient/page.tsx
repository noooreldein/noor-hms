'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';
import { StatCard } from '@/components/ui/StatCard';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { fmtDateTime } from '@/lib/dates';

export default function PatientHome() {
  const [appts, setAppts] = useState<any[]>([]);
  const [rx, setRx] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    api('/api/patient/appointments').then(setAppts).catch(() => {});
    api('/api/patient/prescriptions').then(setRx).catch(() => {});
    api('/api/chat/unread').then(d => setUnread(d.unread)).catch(() => {});
  }, []);

  const upcoming = appts.filter(a => a.status === 'SCHEDULED' && new Date(a.date) >= new Date()).slice(0, 4);

  return (
    <>
      <h1 className="mb-6 text-xl font-extrabold">مرحباً بك 👋</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="مواعيد قادمة" value={appts.filter(a => a.status === 'SCHEDULED').length} tone="text-emerald-600" />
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
                    <span className="font-semibold">د. {a.doctor}</span>
                    <Badge tone={s.tone}>{s.label}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">{a.clinic} · <span className="font-mono">{fmtDateTime(a.date)}</span></div>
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
                <div className="mt-0.5 text-xs text-slate-500">د. {p.doctor} · {(p.medications as any[]).length} دواء</div>
              </div>
            ))}
            {!rx.length && <div className="py-6 text-center text-sm text-slate-500">لا روشتات بعد</div>}
          </div>
        </div>
      </div>
    </>
  );
}
