'use client';
/**
 * The receipt a patient walks out with.
 *
 * It says what was paid, on which bill, by which method, and what is left. It names no test and
 * shows no value: a receipt is a money document, and what a patient had tested is not the
 * business of whoever finds it on the pavement.
 */
import { useEffect, useState } from 'react';
import { Money } from '@/components/Money';
import { amountRun } from '@/lib/money';
import { Ref } from '@/components/Ref';
import { Phone } from '@/components/Phone';
import { useParams } from 'next/navigation';
import { api } from '@/lib/client';
import { arabicCount, COUNTS } from '@/lib/arabic-count';

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/**
 * One setting for every digit on the page.
 *
 * The report already follows the lab's numeral style; a receipt that prints its date in
 * Arabic-Indic digits and its money in Latin ones looks like two documents stapled together, and
 * it is the same setting that should decide both.
 */
function digits(text: string, style: string): string {
  if (style !== 'ARABIC_INDIC') return text;
  return text.replace(/[0-9]/g, d => ARABIC_DIGITS[Number(d)]);
}

// the amount's string comes from money.ts, the same one the screens use: the receipt used to build
// its own ("1234.00 ج.م") and so disagreed with the screen ("1,234.00 ج.م") on every amount over 999
function money(minor: number, style: string): string {
  return amountRun(minor, style);
}

function stamp(iso: string | null, style: string, timeZone = 'Africa/Cairo'): string {
  if (!iso) return '—';
  // the date is formatted with Latin digits and then converted, so the setting decides once
  // 24-hour, no am/pm: an English «am» inside an Arabic line is a word the reader has to
  // translate, and a date with a comma in it gets reordered by bidi
  const text = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso)).replace(',', '');
  return digits(text, style);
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
  const style: string = lab?.numeralStyle ?? 'LATIN';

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
          {lab?.phone && <div className="text-xs text-soft"><Phone value={lab.phone} /></div>}
          {lab?.taxRegistrationNumber && (
            <div className="text-[11px] text-soft">رقم التسجيل الضريبي: <Ref className="" value={lab.taxRegistrationNumber} /></div>
          )}
        </div>
        <div className="text-left">
          <div className="text-base font-extrabold">إيصال سداد</div>
          <div className="text-[11px] text-soft"><Ref value="PAYMENT RECEIPT" /></div>
          <div className="mt-1 font-mono text-xs"><Ref value={digits(r.receiptNo, style)} /></div>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
        <div><span className="text-soft">المريض: </span><span className="font-bold text-ink">{r.patient.name}</span></div>
        <div><span className="text-soft">التاريخ: </span><Ref className="font-mono" value={stamp(r.receivedAt, style, tz)} /></div>
        <div><span className="text-soft">الفاتورة: </span><Ref className="font-mono" value={digits(r.invoice.number, style)} /></div>
        <div><span className="text-soft">رقم التقرير: </span><span className="font-mono">{digits(String(r.invoice.reportNo ?? '—'), style)}</span></div>
      </div>

      <table className="mb-3 w-full text-xs">
        <tbody>
          <tr className="border-t border-line">
            <td className="py-1.5 text-soft">إجمالي الطلب</td>
            <td className="py-1.5 text-left font-mono"><Money minor={r.invoice.subtotalMinor} style={style} /></td>
          </tr>
          {r.invoice.discountMinor > 0 && (
            <tr className="border-t border-line">
              {/* the label carries the meaning; a minus sign on the far edge of an RTL row
                  reads as a dash, so the amount is printed plain */}
              <td className="py-1.5 text-soft">خصم{r.invoice.discountReason ? ` — ${r.invoice.discountReason}` : ''}</td>
              <td className="py-1.5 text-left font-mono"><Money minor={r.invoice.discountMinor} style={style} /></td>
            </tr>
          )}
          {r.invoice.taxMinor > 0 && (
            <tr className="border-t border-line">
              <td className="py-1.5 text-soft">ضريبة</td>
              <td className="py-1.5 text-left font-mono"><Money minor={r.invoice.taxMinor} style={style} /></td>
            </tr>
          )}
          <tr className="border-t border-line">
            <td className="py-1.5 font-bold text-ink">المطلوب</td>
            <td className="py-1.5 text-left font-mono font-bold text-ink"><Money minor={r.invoice.totalMinor} style={style} /></td>
          </tr>
          <tr className="border-t border-line">
            <td className="py-1.5 font-bold text-ink">المدفوع الآن ({r.methodLabel})</td>
            <td className="py-1.5 text-left font-mono font-extrabold text-ink"><Money minor={r.amountMinor} style={style} /></td>
          </tr>
          <tr className="border-t border-line">
            <td className="py-1.5 text-soft">الباقي على الفاتورة</td>
            <td className="py-1.5 text-left font-mono"><Money minor={r.balanceMinor} style={style} /></td>
          </tr>
        </tbody>
      </table>

      <div className="text-[11px] text-soft">
        استلم: {r.receivedByName ?? '—'} · {arabicCount(r.invoice.items, COUNTS.test)}
        {r.note ? ` · ${r.note}` : ''}
      </div>
      <div className="mt-4 border-t border-line pt-2 text-[10px] text-soft">
        إيصال سداد فقط — ليس تقرير تحاليل ولا يحمل أي نتيجة. برجاء الاحتفاظ به عند الاستلام.
      </div>
      </div>
    </div>
  );
}
