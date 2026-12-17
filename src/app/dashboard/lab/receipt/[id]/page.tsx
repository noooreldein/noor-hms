'use client';
/**
 * The receipt a patient walks out with.
 *
 * It says what was paid, on which bill, by which method, and what is left. It names no test and
 * shows no value: a receipt is a money document, and what a patient had tested is not the
 * business of whoever finds it on the pavement.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/client';

const egp = (minor: number) => `${(minor / 100).toFixed(2)} ج.م`;

function stamp(iso: string | null, timeZone = 'Africa/Cairo'): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
}

export default function ReceiptPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/api/lab/receipts/${params.id}`)
      .then((res: any) => setData(res))
      .catch((e: any) => setError(e?.message ?? 'مش قادر أفتح الإيصال'));
  }, [params.id]);

  if (error) return <div className="p-6 text-sm font-bold text-bad-ink">{error}</div>;
  if (!data) return <div className="p-6 text-sm text-soft">بيحمّل…</div>;

  const { receipt: r, lab } = data;
  const tz = lab?.timezone ?? 'Africa/Cairo';

  return (
    <div className="mx-auto max-w-2xl">
      {/* the print rules live with the document they print, like the report's */}
      <style jsx global>{`
        @media print {
          aside, nav, header, .no-print { display: none !important; }
          body { background: #fff !important; }
          .receipt { box-shadow: none !important; border: 0 !important; margin: 0 !important; max-width: none !important; }
        }
        @page { size: A5; margin: 10mm; }
      `}</style>

      <div className="no-print mb-3 flex items-center justify-between">
        <a href="/dashboard/lab/billing" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع للفواتير</a>
        <button onClick={() => window.print()} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink">طباعة / PDF</button>
      </div>

      <div className="receipt rounded-2xl border border-line bg-white p-6">
      <div className="mb-4 flex items-start justify-between border-b border-line pb-3">
        <div>
          <div className="text-lg font-extrabold">{lab?.name ?? '—'}</div>
          <div className="text-xs text-soft">{lab?.address ?? ''}</div>
          {lab?.phone && <div className="text-xs text-soft" dir="ltr">{lab.phone}</div>}
          {lab?.taxRegistrationNumber && (
            <div className="text-[11px] text-soft">رقم التسجيل الضريبي: <span dir="ltr">{lab.taxRegistrationNumber}</span></div>
          )}
        </div>
        <div className="text-left">
          <div className="text-base font-extrabold">إيصال سداد</div>
          <div className="text-[11px] text-soft" dir="ltr">PAYMENT RECEIPT</div>
          <div className="mt-1 font-mono text-xs" dir="ltr">{r.receiptNo}</div>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
        <div><span className="text-soft">المريض: </span><span className="font-bold text-ink">{r.patient.name}</span></div>
        <div><span className="text-soft">التاريخ: </span><span className="font-mono">{stamp(r.receivedAt, tz)}</span></div>
        <div><span className="text-soft">الفاتورة: </span><span className="font-mono" dir="ltr">{r.invoice.number}</span></div>
        <div><span className="text-soft">رقم التقرير: </span><span className="font-mono">{r.invoice.reportNo ?? '—'}</span></div>
      </div>

      <table className="mb-3 w-full text-xs">
        <tbody>
          <tr className="border-t border-line">
            <td className="py-1.5 text-soft">إجمالي الطلب</td>
            <td className="py-1.5 text-left font-mono">{egp(r.invoice.subtotalMinor)}</td>
          </tr>
          {r.invoice.discountMinor > 0 && (
            <tr className="border-t border-line">
              <td className="py-1.5 text-soft">خصم</td>
              <td className="py-1.5 text-left font-mono">− {egp(r.invoice.discountMinor)}</td>
            </tr>
          )}
          <tr className="border-t border-line">
            <td className="py-1.5 font-bold text-ink">المطلوب</td>
            <td className="py-1.5 text-left font-mono font-bold text-ink">{egp(r.invoice.totalMinor)}</td>
          </tr>
          <tr className="border-t border-line">
            <td className="py-1.5 font-bold text-ink">المدفوع الآن ({r.methodLabel})</td>
            <td className="py-1.5 text-left font-mono font-extrabold text-ink">{egp(r.amountMinor)}</td>
          </tr>
          <tr className="border-t border-line">
            <td className="py-1.5 text-soft">الباقي على الفاتورة</td>
            <td className="py-1.5 text-left font-mono">{egp(r.balanceMinor)}</td>
          </tr>
        </tbody>
      </table>

      <div className="text-[11px] text-soft">
        استلم: {r.receivedByName ?? '—'} · عدد البنود: {r.invoice.items}
        {r.note ? ` · ${r.note}` : ''}
      </div>
      <div className="mt-4 border-t border-line pt-2 text-[10px] text-soft">
        إيصال سداد فقط — ليس تقرير تحاليل ولا يحمل أي نتيجة. برجاء الاحتفاظ به عند الاستلام.
      </div>
      </div>
    </div>
  );
}
