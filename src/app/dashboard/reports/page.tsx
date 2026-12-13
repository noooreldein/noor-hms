'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { StatCard } from '@/components/ui/StatCard';
import { BarChart, LineChart, DonutChart } from '@/components/charts/Charts';
import { DateField } from '@/components/ui/DateField';
import { Table } from '@/components/ui/Table';
import { Badge } from '@/components/ui/Badge';
import { fmtEGP, fmtDrawerDiff } from '@/lib/money';
import { fmtDate, doctorName } from '@/lib/format';

const METHOD_LABEL: Record<string, string> = {
  CASH: 'كاش', CARD: 'بطاقة', WALLET: 'محفظة إلكترونية', TRANSFER: 'تحويل بنكي', OTHER: 'أخرى',
};

export default function ReportsPage() {
  const [d, setD] = useState<any>(null);
  const [day, setDay] = useState<string>('');
  const [daily, setDaily] = useState<any>(null);
  const [byDoctor, setByDoctor] = useState<any>(null);

  useEffect(() => { api('/api/reports').then(setD).catch(() => {}); }, []);

  const loadDaily = useCallback((date: string) => {
    api<any>(`/api/reports/daily${date ? `?date=${date}` : ''}`).then(r => {
      setDaily(r);
      setDay(r.date);
    }).catch(() => {});
  }, []);
  useEffect(() => { loadDaily(''); }, [loadDaily]);

  useEffect(() => { api('/api/reports/doctors').then(setByDoctor).catch(() => {}); }, []);

  if (!d) return <div className="text-sm text-slate-500">جاري التحميل...</div>;

  return (
    <>
      <div className="mb-4">
        <h1 className="text-xl font-extrabold">التقارير والتحليلات</h1>
        <div className="text-xs text-slate-500">
          الأرقام محسوبة من الدفعات المسجلة فعلياً — مش من حالة الفاتورة
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="إجمالي المحصل" value={fmtEGP(d.collectedMinor)} tone="text-emerald-600" />
        <StatCard label="مستحق التحصيل" value={fmtEGP(d.outstandingMinor)} tone={d.outstandingMinor ? 'text-red-600' : 'text-slate-900'} />
        <StatCard label="إجمالي الفواتير" value={fmtEGP(d.invoicedMinor)} tone="text-brand-600" />
        <StatCard label="عدد المرضى" value={d.patients} />
      </div>

      {/* ---- the daily close ---- */}
      <div className="card mt-5">
        <div className="card-head">
          <h3 className="font-bold">تقفيل اليوم</h3>
          <div className="flex items-center gap-2">
            <div className="w-40">
              <DateField value={day} onChange={iso => loadDaily(iso)} />
            </div>
          </div>
        </div>
        <div className="card-body">
          {!daily ? <div className="py-4 text-center text-sm text-slate-500">جاري التحميل...</div> : (
            <>
              <div className="mb-3 flex flex-wrap items-end gap-6">
                <div>
                  <div className="text-[11px] text-slate-500">محصل {daily.dateLabel}</div>
                  <div className="text-2xl font-extrabold text-emerald-700">{fmtEGP(daily.totalMinor)}</div>
                </div>
                <div className="text-xs text-slate-500">
                  {daily.live && <span className="me-2 rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-700">النهاردة — الأرقام لحد دلوقتي</span>}
                  {daily.count} دفعة · {daily.invoicesIssued} فاتورة صادرة · {daily.appointments} موعد
                  {daily.cashMinor > 0 && <> · كاش مستلم {fmtEGP(daily.cashMinor)}{daily.changeMinor > 0 && ` (باقي مُعاد ${fmtEGP(daily.changeMinor)})`}</>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {daily.byMethod.map((m: any) => (
                    <Badge key={m.method} tone="primary">{METHOD_LABEL[m.method] ?? m.method}: {fmtEGP(m.totalMinor)}</Badge>
                  ))}
                </div>
              </div>
              {(daily.handovers ?? []).length > 0 && (
                <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="mb-1 text-xs font-bold text-slate-700">
                    تسليم الدرج — {daily.handovers.length} تسليم، صافي الفرق {fmtDrawerDiff(daily.handoverDiffMinor ?? 0)}
                  </div>
                  {daily.handovers.map((h: any) => (
                    <div key={h.id} className="text-[11px] leading-5 text-slate-600">
                      <span className="font-bold text-slate-700">{h.point}</span> · {h.giver} سلّم {fmtEGP(h.countedMinor)} · {h.receiver} عدّ {fmtEGP(h.receivedMinor)}
                      <span className="text-slate-400"> — افتتاحي {fmtEGP(h.openingMinor)}، متحصل {fmtEGP(h.takenMinor)}، المفروض {fmtEGP(h.expectedMinor)}</span>
                      <span className={h.countDiffMinor === 0 ? 'text-slate-500' : h.countDiffMinor < 0 ? ' font-bold text-red-600' : ' font-bold text-amber-600'}>
                        {' '}— فرق الجرد {fmtDrawerDiff(h.countDiffMinor)}
                      </span>
                      <span className={h.handoverDiffMinor === 0 ? 'text-slate-500' : ' font-bold text-red-600'}>
                        {' '}— فرق التسليم {fmtDrawerDiff(h.handoverDiffMinor)}
                      </span>
                      <span className="text-slate-400"> · {fmtDate(h.at)}</span>
                    </div>
                  ))}
                </div>
              )}
              {daily.rows.length ? (
                <div className="max-h-80 overflow-y-auto">
                  <table className="w-full">
                    <thead><tr>
                      <th className="th">الإيصال</th><th className="th">المريض</th><th className="th">الطبيب</th>
                      <th className="th">الفاتورة</th><th className="th">الطريقة</th><th className="th">المبلغ</th><th className="th"></th>
                    </tr></thead>
                    <tbody>
                      {daily.rows.map((r: any) => (
                        <tr key={r.id}>
                          <td className="td font-mono text-xs">{r.receiptNumber}</td>
                          <td className="td font-semibold">{r.patient}</td>
                          <td className="td text-xs text-slate-500">{r.doctor ? doctorName(r.doctor) : '—'}</td>
                          <td className="td font-mono text-xs">{r.invoiceNumber}</td>
                          <td className="td text-xs">{METHOD_LABEL[r.method] ?? r.method}</td>
                          <td className="td font-mono text-xs font-bold">{fmtEGP(r.amountMinor)}</td>
                          <td className="td">
                            <a href={`/api/payments/${r.id}/receipt`} target="_blank" rel="noreferrer"
                              className="text-[11px] font-bold text-brand-600">إيصال</a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <div className="py-4 text-center text-sm text-slate-500">لا دفعات في هذا اليوم</div>}
            </>
          )}
        </div>
      </div>

      {/* ---- per doctor, from payments ---- */}
      <div className="card mt-5">
        <div className="card-head">
          <h3 className="font-bold">تحصيل كل طبيب</h3>
          <span className="text-xs text-slate-500">
            {byDoctor ? `من ${fmtDate(byDoctor.from)} إلى ${fmtDate(byDoctor.to)}` : ''}
          </span>
        </div>
        <div className="card-body p-0">
          <Table cols={['الطبيب', 'المحصل', 'عدد الدفعات', 'فواتير', 'مواعيد', 'مواعيد مكتملة']} rows={byDoctor?.rows ?? []}
            empty="لا دفعات في الفترة"
            render={(r: any) => [
              <td key="n" className="td font-semibold">{r.name}{r.specialty ? <span className="text-[11px] text-slate-500"> · {r.specialty}</span> : null}</td>,
              <td key="c" className="td font-mono font-bold">{fmtEGP(r.collectedMinor)}</td>,
              <td key="p" className="td text-xs">{r.payments}</td>,
              <td key="i" className="td text-xs">{r.invoices}</td>,
              <td key="a" className="td text-xs">{r.appointments}</td>,
              <td key="d" className="td text-xs">{r.completed}</td>,
            ]} />
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="card">
          <div className="card-head"><h3 className="font-bold">المحصل — آخر 6 أشهر</h3></div>
          <div className="card-body">
            <BarChart data={d.months.map((m: any) => ({ label: m.label, value: Math.round(m.revenueMinor / 100) }))} />
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h3 className="font-bold">المواعيد — آخر 6 أشهر</h3></div>
          <div className="card-body"><LineChart data={d.months.map((m: any) => ({ label: m.label, value: m.appointments }))} /></div>
        </div>
        <div className="card">
          <div className="card-head"><h3 className="font-bold">حالات المواعيد</h3></div>
          <div className="card-body"><DonutChart data={d.statusCounts} /></div>
        </div>
        <div className="card">
          <div className="card-head"><h3 className="font-bold">المواعيد حسب الطبيب</h3></div>
          <div className="card-body">
            {d.byDoctor.length ? <BarChart data={d.byDoctor} height={190} /> : <div className="py-8 text-center text-sm text-slate-500">لا بيانات بعد</div>}
          </div>
        </div>
      </div>
      <div className="card mt-5">
        <div className="card-head"><h3 className="font-bold">قيمة مخزون الصيدلية</h3></div>
        <div className="card-body"><span className="text-2xl font-extrabold text-brand-600">{fmtEGP(d.inventoryValueMinor)}</span></div>
      </div>
    </>
  );
}
