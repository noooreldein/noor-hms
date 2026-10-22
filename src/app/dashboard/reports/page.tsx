'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { StatCard } from '@/components/ui/StatCard';
import { BarChart, LineChart, DonutChart } from '@/components/charts/Charts';
import { fmtEGP } from '@/lib/money';

export default function ReportsPage() {
  const [d, setD] = useState<any>(null);
  useEffect(() => { api('/api/reports').then(setD).catch(() => {}); }, []);

  if (!d) return <div className="text-sm text-slate-500">جاري التحميل...</div>;

  return (
    <>
      <div className="mb-4">
        <h1 className="text-xl font-extrabold">التقارير والتحليلات</h1>
        <div className="text-xs text-slate-500">أرقام عيادتك فقط — تتحدث فوراً مع كل عملية</div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="إجمالي الإيرادات" value={fmtEGP(d.totalRevenue)} tone="text-brand-600" />
        <StatCard label="محصل فعلياً" value={fmtEGP(d.paidRevenue)} tone="text-emerald-600" />
        <StatCard label="مستحق التحصيل" value={fmtEGP(d.outstanding)} tone={d.outstanding ? 'text-red-600' : 'text-slate-900'} />
        <StatCard label="عدد المرضى" value={d.patients} />
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="card">
          <div className="card-head"><h3 className="font-bold">الإيرادات — آخر ٦ أشهر</h3></div>
          <div className="card-body"><BarChart data={d.months.map((m: any) => ({ label: m.label, value: m.revenue }))} /></div>
        </div>
        <div className="card">
          <div className="card-head"><h3 className="font-bold">المواعيد — آخر ٦ أشهر</h3></div>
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
        <div className="card-body"><span className="text-2xl font-extrabold text-brand-600">{fmtEGP(d.inventoryValue)}</span></div>
      </div>
    </>
  );
}
