'use client';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { StatCard } from '@/components/ui/StatCard';
import { BarChart, LineChart, DonutChart } from '@/components/charts/Charts';
import { DateField } from '@/components/ui/DateField';
import { Table } from '@/components/ui/Table';
import { Badge } from '@/components/ui/Badge';
import { fmtEGP, fmtDrawerDiff } from '@/lib/money';
import { fmtDate, doctorName } from '@/lib/format';
import { Ident } from '@/components/ui/Ident';
import { DateText } from '@/components/Unit';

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

  if (!d) return <div className="text-sm text-soft">جاري التحميل...</div>;

  return (
    <>
      <div className="mb-4">
        <h1 className="text-xl font-extrabold">التقارير والتحليلات</h1>
        <div className="text-xs text-soft">
          فواتير اليوم ومدفوعه ومستحقه من فواتير اليوم نفسه — والدفعات اللي اتحصلت (بما فيها دفعات على فواتير قديمة) في بطاقة اليوم تحت
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {/* the three money cards are the same base — the invoices issued on the
            chosen day — so a reader who subtracts them gets the third */}
        <StatCard label="فواتير اليوم" value={daily?.invoicedMinor ?? 0} format="money" />
        <StatCard label="مدفوع على فواتير اليوم" value={daily?.coveredMinor ?? 0} format="money" />
        {/* a receivable is ordinary business, not a fault: plain ink, no red */}
        <StatCard label="مستحق على فواتير اليوم" value={daily?.outstandingMinor ?? 0} format="money"
          sub={(daily?.overdueMinor ?? 0) > 0 ? `منه ${fmtEGP(daily.overdueMinor)} فات ميعادها` : undefined} />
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
          {!daily ? <div className="py-4 text-center text-sm text-soft">جاري التحميل...</div> : (
            <>
              <div className="mb-3 flex flex-wrap items-end gap-6">
                <div>
                  <div className="text-[11px] text-soft">محصل {daily.dateLabel}</div>
                  <div className="text-2xl font-extrabold text-ink">{fmtEGP(daily.totalMinor)}</div>
                </div>
                <div className="text-xs text-soft">
                  {daily.live && <span className="me-2 rounded-full bg-warn-fill px-2 py-0.5 font-bold text-warn-ink">النهاردة — الأرقام لحد دلوقتي</span>}
                  {arabicCount(daily.count, COUNTS.payment)} · {arabicCount(daily.invoicesIssued, COUNTS.invoice)} صادرة · {arabicCount(daily.appointments, COUNTS.appointment)}
                  {daily.cashMinor > 0 && <> · كاش مستلم {fmtEGP(daily.cashMinor)}{daily.changeMinor > 0 && ` (باقي مُعاد ${fmtEGP(daily.changeMinor)})`}</>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {daily.byMethod.map((m: any) => (
                    <Badge key={m.method} tone="primary">{METHOD_LABEL[m.method] ?? m.method}: {fmtEGP(m.totalMinor)}</Badge>
                  ))}
                </div>
              </div>
              {(daily.handovers ?? []).length > 0 && (
                <div className="mb-4 rounded-xl border border-line bg-canvas px-4 py-3">
                  <div className="mb-1 text-xs font-bold text-ink">
                    تسليم الدرج — {daily.handovers.length} تسليم، صافي الفرق {fmtDrawerDiff(daily.handoverDiffMinor ?? 0)}
                  </div>
                  {daily.handovers.map((h: any) => (
                    <div key={h.id} className="mt-2 rounded-lg bg-surface px-3 py-2">
                      <div className="mb-1 flex flex-wrap items-baseline gap-2 text-[11px] text-soft">
                        <span className="font-bold text-ink">نقطة الكاش: {h.point}</span>
                        <span><DateText value={h.at} /></span>
                      </div>
                      {/* four stacks, each one readable as a sum: the drawer's
                          money, then the count against what was expected, then
                          the handover against the count. A difference sits
                          directly under the two numbers it subtracts. */}
                      <div className="grid grid-cols-1 gap-3 text-[11px] sm:grid-cols-4 sm:gap-x-4">
                        <div className="space-y-1">
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">من سلّم</span><span className="font-semibold text-ink">{h.giver}</span></div>
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">استلم</span><span className="font-semibold text-ink">{h.receiver}</span></div>
                        </div>
                        <div className="space-y-1 border-t border-line pt-2 sm:border-0 sm:pt-0">
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">افتتاحي</span><span className="font-mono">{fmtEGP(h.openingMinor)}</span></div>
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">متحصل</span><span className="font-mono">{fmtEGP(h.takenMinor)}</span></div>
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">المفروض</span><span className="font-mono">{fmtEGP(h.expectedMinor)}</span></div>
                        </div>
                        <div className="space-y-1 border-t border-line pt-2 sm:border-0 sm:pt-0">
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">المفروض</span><span className="font-mono">{fmtEGP(h.expectedMinor)}</span></div>
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">العدّ (اللي سلّم)</span><span className="font-mono">{fmtEGP(h.countedMinor)}</span></div>
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">فرق الجرد</span>
                            <span className={`font-mono font-bold ${h.countDiffMinor === 0 ? 'text-soft' : h.countDiffMinor < 0 ? 'text-bad-ink' : 'text-warn-ink'}`}>{fmtDrawerDiff(h.countDiffMinor)}</span></div>
                        </div>
                        <div className="space-y-1 border-t border-line pt-2 sm:border-0 sm:pt-0">
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">العدّ (اللي سلّم)</span><span className="font-mono">{fmtEGP(h.countedMinor)}</span></div>
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">عدّ المستلم</span><span className="font-mono">{fmtEGP(h.receivedMinor)}</span></div>
                          <div className="flex items-baseline justify-between gap-2"><span className="text-soft">فرق التسليم</span>
                            <span className={`font-mono font-bold ${h.handoverDiffMinor === 0 ? 'text-soft' : 'text-bad-ink'}`}>{fmtDrawerDiff(h.handoverDiffMinor)}</span></div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {daily.rows.length ? (
                <div className="max-h-80 overflow-y-auto">
                  <table className="w-full">
                    <thead><tr>
                      <th className="th hidden sm:table-cell">الإيصال</th><th className="th">المريض</th><th className="th hidden sm:table-cell">الطبيب</th>
                      <th className="th hidden sm:table-cell">الفاتورة</th><th className="th hidden sm:table-cell">الطريقة</th><th className="th">المبلغ</th><th className="th"></th>
                    </tr></thead>
                    <tbody>
                      {daily.rows.map((r: any) => (
                        <tr key={r.id}>
                          <td className="td hidden font-mono text-xs sm:table-cell"><Ident>{r.receiptNumber}</Ident></td>
                          <td className="td font-semibold">{r.patient}</td>
                          <td className="td hidden text-xs text-soft sm:table-cell">{r.doctor ? doctorName(r.doctor) : '—'}</td>
                          <td className="td hidden font-mono text-xs sm:table-cell">{r.invoiceNumber}</td>
                          <td className="td hidden text-xs sm:table-cell">{METHOD_LABEL[r.method] ?? r.method}</td>
                          <td className="td whitespace-nowrap font-mono text-xs font-bold">{fmtEGP(r.amountMinor)}</td>
                          <td className="td">
                            <a href={`/api/payments/${r.id}/receipt`} target="_blank" rel="noreferrer"
                              className="text-[11px] font-bold text-primary-600">إيصال</a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <div className="py-4 text-center text-sm text-soft">لا دفعات في هذا اليوم</div>}
            </>
          )}
        </div>
      </div>

      {/* ---- per doctor, from payments ---- */}
      <div className="card mt-5">
        <div className="card-head">
          <h3 className="font-bold">تحصيل كل طبيب</h3>
          <span className="text-xs text-soft">
            {byDoctor ? <span>من <DateText value={byDoctor.from} /> إلى <DateText value={byDoctor.to} /></span> : ''}
          </span>
        </div>
        <div className="card-body p-0">
          <Table cols={['الطبيب', 'المحصل', 'عدد الدفعات', 'فواتير', 'مواعيد', 'مواعيد مكتملة']} rows={byDoctor?.rows ?? []}
            empty="لا دفعات في الفترة"
            headClasses={['', '', 'hidden sm:table-cell', '', 'hidden sm:table-cell', 'hidden sm:table-cell']}
            render={(r: any) => [
              <td key="n" className="td font-semibold">{r.name}{r.specialty ? <span className="text-[11px] text-soft"> · {r.specialty}</span> : null}</td>,
              <td key="c" className="td font-mono font-bold">{fmtEGP(r.collectedMinor)}</td>,
              <td key="p" className="td hidden text-xs sm:table-cell">{r.payments}</td>,
              <td key="i" className="td text-xs">{r.invoices}</td>,
              <td key="a" className="td hidden text-xs sm:table-cell">{r.appointments}</td>,
              <td key="d" className="td hidden text-xs sm:table-cell">{r.completed}</td>,
            ]} />
        </div>
      </div>

      {/* a grid item defaults to min-width:auto, so a chart card refused to shrink below its
          content and pushed the page 176px sideways at 390; min-w-0 lets the card take the
          column and the chart scroll inside it */}
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="card min-w-0">
          <div className="card-head"><h3 className="font-bold">المحصل — آخر 6 أشهر</h3></div>
          <div className="card-body">
            <BarChart data={d.months.map((m: any) => ({ label: m.label, value: Math.round(m.revenueMinor / 100) }))} />
          </div>
        </div>
        <div className="card min-w-0">
          <div className="card-head"><h3 className="font-bold">المواعيد — آخر 6 أشهر</h3></div>
          <div className="card-body"><LineChart data={d.months.map((m: any) => ({ label: m.label, value: m.appointments }))} /></div>
        </div>
        <div className="card min-w-0">
          <div className="card-head"><h3 className="font-bold">حالات المواعيد</h3></div>
          <div className="card-body"><DonutChart data={d.statusCounts} /></div>
        </div>
        <div className="card min-w-0">
          <div className="card-head"><h3 className="font-bold">المواعيد حسب الطبيب</h3></div>
          <div className="card-body">
            {d.byDoctor.length ? <BarChart data={d.byDoctor} height={190} /> : <div className="py-8 text-center text-sm text-soft">لا بيانات بعد</div>}
          </div>
        </div>
      </div>
      <div className="card mt-5">
        <div className="card-head"><h3 className="font-bold">قيمة مخزون الصيدلية</h3></div>
        <div className="card-body"><span className="text-2xl font-extrabold text-primary-600">{fmtEGP(d.inventoryValueMinor)}</span></div>
      </div>
    </>
  );
}
