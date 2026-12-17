'use client';
/**
 * One report, as the patient reads it.
 *
 * The same facts the paper carries: file number, order date, collection, lab receipt, release, and
 * who approved it. A report that has not been released says so and shows nothing — a patient reading
 * a draft would be reading a number the lab has not signed.
 */
import { useEffect, useState } from 'react';
import { Ref } from '@/components/Ref';
import { useParams } from 'next/navigation';
import { Badge } from '@/components/ui/Badge';
import { isoToDdMmYyyy, toArabicDigits } from '@/lib/format';
import { Phone } from '@/components/Phone';

export default function PatientLabReportPage() {
  const params = useParams<{ id: string }>();
  const [order, setOrder] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/patient/lab/orders/${params.id}`)
      .then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'تعذر تحميل التقرير'); return r.json(); })
      .then(setOrder).catch(e => setError(e.message));
  }, [params.id]);

  const style: string = order?.lab?.numeralStyle ?? 'LATIN';
  const num = (n: number | string) => (style === 'ARABIC_INDIC' ? toArabicDigits(n) : String(n));
  const day = (iso: string | null | undefined) => {
    if (!iso) return '—';
    const d = isoToDdMmYyyy(iso);
    return style === 'ARABIC_INDIC' ? toArabicDigits(d) : d;
  };
  const clock = (iso: string) => {
    const d = new Date(iso);
    return `${num(String(d.getHours()).padStart(2, '0'))}:${num(String(d.getMinutes()).padStart(2, '0'))}`;
  };

  if (error) return <div className="p-6 text-sm font-bold text-bad-ink">{error}</div>;
  if (!order) return <div className="p-6 text-sm text-soft">جاري التحميل...</div>;

  const heading = order.released ? 'تقرير' : 'طلب';
  const age = order.patient?.birthDate
    ? Math.max(0, Math.floor((Date.now() - new Date(order.patient.birthDate).getTime()) / (365.25 * 86_400_000)))
    : null;

  return (
    <div className="mx-auto max-w-[820px] space-y-3 p-4">
      <div className="flex items-start justify-between gap-3 border-b border-line pb-2">
        <div>
          <h1 className="text-base font-extrabold text-ink">{order.lab?.name}</h1>
          {/* Each item is its own unit with its own spacing. A text separator
              between them led every wrapped line at 390, separating nothing. */}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-soft">
            <span className="font-semibold text-ink">{order.patient?.name}</span>
            {order.patient?.gender && <span>{order.patient.gender}</span>}
            {age != null && <span>{num(age)} سنة</span>}
            {order.patient?.fileNo != null && <span>رقم الملف {num(order.patient.fileNo)}</span>}
            {order.reportNo != null && <span>{heading} #{num(order.reportNo)}</span>}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge tone={order.released ? 'green' : 'amber'} shape={order.released ? 'pill' : 'outline'}>
            {order.released ? 'صدر التقرير' : 'لم يُعتمد بعد'}
          </Badge>
          {order.released && order.approvedBy && (
            <div className="flex flex-wrap justify-end gap-x-2 text-[10px] text-soft">
              <span className="whitespace-nowrap">اعتمده {order.approvedBy}</span>
              {order.approvedAt && <span className="whitespace-nowrap">{day(order.approvedAt)} الساعة {clock(order.approvedAt)}</span>}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-soft">
        <span>تاريخ الطلب {day(order.orderedAt)}</span>
        {order.collectedAt && <span>سحب العينة {day(order.collectedAt)}</span>}
        {order.receivedAt && <span>استلام المعمل {day(order.receivedAt)}</span>}
        {order.releasedAt && <span>تاريخ الإفراج {day(order.releasedAt)}</span>}
      </div>

      {!order.released && (
        <div className="rounded-xl border border-dashed border-line bg-canvas px-3 py-2 text-xs text-soft">
          لم يُعتمد التقرير بعد. تظهر القيم هنا بعد اعتماد المعمل وإفراج التقرير.
        </div>
      )}

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-y border-line text-xs text-soft">
            <th className="py-1 text-right font-bold">التحليل</th>
            <th className="py-1 text-right font-bold">النتيجة</th>
            <th className="py-1 text-right font-bold">الوحدة</th>
            <th className="py-1 text-right font-bold">المدى الطبيعي</th>
          </tr>
        </thead>
        <tbody>
          {order.tests.map((t: any) => (
            <tr key={t.id} className="border-b border-line">
              <td className="py-1.5 text-ink">{t.name}</td>
              <td className="py-1.5 font-mono text-ink">
                {t.result?.pending ? <span className="whitespace-nowrap text-soft">قيد الاعتماد</span> : t.result ? num(t.result.value ?? '—') : <span className="text-soft">—</span>}
              </td>
              <td className="py-1.5 font-mono text-ink"><Ref value={t.result?.unit ?? t.unit ?? '—'} /></td>
              <td className="py-1.5 font-mono text-soft">
                <Ref value={t.result && !t.result.pending && (t.result.rangeLow != null || t.result.rangeHigh != null)
                  ? `${num(t.result.rangeLow ?? '')}–${num(t.result.rangeHigh ?? '')}`
                  : '—'} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="text-[11px] text-soft">
        المعمل هو من يعتمد التقرير ويُفرجه. لأي استفسار عن النتيجة، تواصل مع المعمل{order.lab?.phone ? ' على ' : ''}{order.lab?.phone && <Phone value={num(order.lab.phone)} />}.
      </div>
    </div>
  );
}
