'use client';
/**
 * The report as the referring doctor prints it.
 *
 * The document is <ReportDocument> — the same component the lab's own screen renders — so the paper a
 * doctor hands a patient cannot drift from the paper the lab hands them. What differs is the door: this
 * page asks /api/doctor/orders/<id>/report, which answers only for an order this doctor placed and only
 * once the report has been released. An unreleased report and somebody else's report both answer 404,
 * because the difference between them is information.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import ReportDocument from '@/components/lab/ReportDocument';

export default function DoctorReportPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const [data, setData] = useState<any>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    fetch(`/api/doctor/orders/${orderId}/report`)
      .then(async r => { if (!r.ok) throw new Error('missing'); return r.json(); })
      .then(setData)
      .catch(() => setMissing(true));
  }, [orderId]);

  if (missing) {
    return (
      <div className="mx-auto max-w-[820px] p-6">
        <div className="text-sm font-bold text-red-700">لا يوجد تقرير مُفرج عنه لهذا الطلب.</div>
        <div className="mt-2 text-xs text-soft">يظهر التقرير هنا بعد اعتماد المعمل وإفراجه.</div>
        <Link href="/doctor" className="mt-4 inline-block rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</Link>
      </div>
    );
  }
  if (!data) return <div className="p-6 text-sm text-soft">جاري التحميل…</div>;

  return (
    <div className="mx-auto max-w-[820px]">
      <div className="no-print mb-3 flex items-center justify-between">
        <Link href={`/doctor/orders/${orderId}`} className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</Link>
        <button onClick={() => window.print()} className="btn-primary btn-sm px-4">طباعة / PDF</button>
      </div>
      <ReportDocument data={data} />
    </div>
  );
}
