'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';
import { CAPABILITIES } from '@/lib/edition-capabilities';
import { StatCard } from '@/components/ui/StatCard';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { Reveal } from '@/components/ui/Reveal';
import { BarChart } from '@/components/charts/Charts';
import { fmtEGP } from '@/lib/money';
import { fmtInt } from '@/lib/format';
import { fmtDateTime } from '@/lib/dates';
import { doctorName } from '@/lib/format';
import { DateText } from '@/components/Unit';

export default function OverviewPage() {
  const [data, setData] = useState<any>(null);
  useEffect(() => { api('/api/dashboard').then(setData).catch(() => {}); }, []);

  if (!data) return <div className="text-sm text-soft">جاري التحميل...</div>;

  const k = data.kpis;
  return (
    <>
      <h1 className="mb-6 text-xl font-extrabold">نظرة عامة</h1>
      {(k.unbilled > 0 || (data.servicesNoPrice?.length ?? 0) > 0) && (
        <div className="mb-4 grid gap-2">
          {k.unbilled > 0 && (
            <Link href="/dashboard/appointments?status=COMPLETED"
              className="flex items-center justify-between rounded-xl bg-bad-fill px-4 py-3 text-sm text-bad-ink">
              {/* every other figure on this screen is today's; this one is not, so it says so */}
              <span className="font-bold">
                {k.unbilled} زيارة تمت ولسه بدون فاتورة — إجمالي كل المواعيد
              </span>
              <span className="text-xs font-bold">اعمل الفواتير من صفحة المواعيد ←</span>
            </Link>
          )}
          {(data.servicesNoPrice?.length ?? 0) > 0 && (
            <div className="flex items-center justify-between rounded-xl bg-warn-fill px-4 py-3 text-sm text-warn-ink">
              <span className="font-bold">
                {data.servicesNoPrice.length} خدمة من غير سعر — الفاتورة مش هتتعمل لها
              </span>
              <span className="text-xs">{data.servicesNoPrice.map((s: any) => s.name).join(' · ')}</span>
            </div>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 min-[1360px]:grid-cols-4">
        <StatCard label="إجمالي المرضى" value={k.patients} />
        <StatCard label="مواعيد اليوم" value={k.todayAppointments} />
        <StatCard label="محصل الشهر" value={k.revenueMonthMinor} format="money" />
        <StatCard label="فواتير غير مدفوعة" value={k.unpaid} tone={k.unpaid ? 'text-bad-ink' : 'text-ink'} />
      </div>

      <Reveal index={1}><div className="mt-5 grid gap-4 lg:grid-cols-3">
        <div className="card min-w-0 lg:col-span-2">
          <div className="card-head"><h3 className="font-bold">مواعيد اليوم</h3>
            <Link href="/dashboard/appointments" className="text-xs font-bold text-primary-600">كل المواعيد ←</Link></div>
          <div className="card-body p-0">
            {data.today.length ? (
              // the day's queue can be wider than a phone: scroll the table, not the page
              <div className="overflow-x-auto">
              <table className="w-full"><tbody>
                {data.today.map((a: any, i: number) => {
                  const s = statusBadge(a.status);
                  return (
                    <tr key={a.id} className="row-in border-b border-line last:border-0"
                      style={{ ['--reveal-i' as string]: i, ['--reveal-count' as string]: data.today.length }}>
                      <td className="td font-mono text-xs"><DateText value={a.date} time /></td>
                      <td className="td font-semibold">{a.patient}</td>
                      <td className="td text-soft">{a.doctor}</td>
                      <td className="td"><Badge tone={s.tone} shape={s.shape}>{s.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody></table>
              </div>
            ) : <div className="py-8 text-center text-sm text-soft">لا مواعيد اليوم</div>}
          </div>
        </div>
        <div className="flex flex-col gap-4">
          {CAPABILITIES.pharmacy && (
          <div className="card">
            <div className="card-head"><h3 className="font-bold">تنبيهات الصيدلية</h3>
              <Badge tone={data.lowStock.length ? 'amber' : 'green'}>{data.lowStock.length}</Badge></div>
            <div className="card-body">
              {data.lowStock.length ? data.lowStock.map((m: any) => (
                <div key={m.id} className="flex items-center justify-between border-b border-line py-2 text-sm last:border-0">
                  <span>{m.name}</span>
                  {m.stock <= 0
                    ? <Badge tone="red">نفد من المخزون</Badge>
                    : <Badge tone="amber">أعد الطلب ({fmtInt(m.stock)})</Badge>}
                </div>
              )) : <div className="py-2 text-center text-sm text-soft">المخزون سليم ✓</div>}
            </div>
          </div>
          )}
          <div className="card">
            <div className="card-head"><h3 className="font-bold">المواعيد القادمة</h3></div>
            <div className="card-body">
              {data.upcoming.length ? data.upcoming.map((a: any, i: number) => (
                <div key={a.id} className="row-in border-b border-line py-2 text-sm last:border-0"
                  style={{ ['--reveal-i' as string]: i, ['--reveal-count' as string]: data.upcoming.length }}>
                  <div className="font-semibold">{a.patient} — <span className="font-mono text-xs text-soft"><DateText value={a.date} time /></span></div>
                  <div className="text-xs text-soft">{doctorName(a.doctor)}</div>
                </div>
              )) : <div className="py-2 text-center text-sm text-soft">لا مواعيد قادمة</div>}
            </div>
          </div>
        </div>
      </div>

      {data.queue && data.queue.length > 0 && (
        <div className="card mt-5">
          <div className="card-head"><h3 className="font-bold">طابور اليوم</h3>
            <span className="text-xs text-soft">بيتحدث تلقائياً مع كل حالة موعد — المريض بيشوفه لايف</span></div>
          <div className="card-body p-0">
            {data.queue.map((q: any, i: number) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3 last:border-0">
                <span className="font-semibold">{doctorName(q.doctor)}</span>
                <div className="flex items-center gap-4 text-xs">
                  {q.next && <span className="text-soft">التالي: <b>{q.next}</b>{q.nextAt ? <> · <DateText value={q.nextAt} time /></> : ''}</span>}
                  <span className="badge bg-primary-50 text-primary-700">{q.waiting} في الانتظار</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card mt-5">
        <div className="card-head"><h3 className="font-bold">المواعيد — آخر 7 أيام</h3>
          <span className="text-xs text-soft">عدد المواعيد في اليوم، من غير الملغي</span></div>
        <div className="card-body">
          <BarChart data={data.week} height={150} />
        </div>
      </div></Reveal>
    </>
  );
}
