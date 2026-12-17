'use client';
/**
 * The result report.
 *
 * The document itself lives in <ReportDocument>, because it is printed from two doors — the lab's own
 * screen and the referring doctor's portal — and a document that exists twice is a document that
 * disagrees with itself. This page is only the fetch and the two states around it.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/client';
import ReportDocument from '@/components/lab/ReportDocument';

export default function ReportPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const [data, setData] = useState<any>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    api(`/api/lab/reports/${orderId}`).then(setData).catch(() => setMissing(true));
  }, [orderId]);

  if (missing) return <div className="text-sm text-bad-ink">الطلب غير موجود</div>;
  if (!data) return <div className="text-sm text-soft">جاري التحميل...</div>;
  return <ReportDocument data={data} />;
}
