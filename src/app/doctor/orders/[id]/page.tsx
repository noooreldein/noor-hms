'use client';
/**
 * One order, as the referring doctor sees it.
 *
 * A report that has not been released says so and shows nothing: a draft number in front of a
 * referring doctor is a result the lab has not signed, and the lab's signature is the whole point.
 */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Badge } from '@/components/ui/Badge';
import { isoToDdMmYyyy, toArabicDigits } from '@/lib/format';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import Link from 'next/link';

export default function DoctorOrderPage() {
  const params = useParams<{ id: string }>();
  const [order, setOrder] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    fetch(`/api/doctor/orders/${params.id}`)
      .then(async r => { if (!r.ok) throw new Error((await r.json()).error ?? 'غير موجود'); return r.json(); })
      .then(setOrder).catch(e => setErr(e.message));
  }, [params.id]);

  if (err) return <div className="p-6 text-sm font-bold text-red-700">{err}</div>;
  if (!order) return <div className="p-6 text-sm text-soft">جاري التحميل…</div>;
  const style: string = order?.numeralStyle ?? 'LATIN';
  const num = (n: number | string) => (style === 'ARABIC_INDIC' ? toArabicDigits(n) : String(n));

  // a request is a request until a report exists: the heading follows the state
  const heading = order.released ? 'تقرير' : 'طلب';
  // a word between the date and the time: two numbers side by side in an RTL line reorder, and the
  // reader cannot tell which is which
  const clock = (iso: string) => {
    const d = new Date(iso);
    return `${num(String(d.getHours()).padStart(2, '0'))}:${num(String(d.getMinutes()).padStart(2, '0'))}`;
  };
  const dayOf = (iso: string) => {
    const d = isoToDdMmYyyy(iso);
    return style === 'ARABIC_INDIC' ? toArabicDigits(d) : d;
  };
  const age = order.patient?.birthDate
    ? Math.max(0, Math.floor((Date.now() - new Date(order.patient.birthDate).getTime()) / (365.25 * 86_400_000)))
    : null;

  return (
    <div className="mx-auto max-w-[820px] space-y-3 p-4">
      <div className="flex items-start justify-between gap-3 border-b border-line pb-2">
        <div>
          <h1 className="text-base font-extrabold text-ink">{order.patient?.name}</h1>
          {/* each field is its own run, so a narrow screen wraps between fields and never inside a name:
              «د. كريم عبد الله» broke with «الله» alone on the line below */}
          <div className="flex flex-wrap gap-x-2 text-xs text-soft">
            {order.patient?.gender ? <span>{order.patient.gender}</span> : null}
            {age != null ? <span>· {num(age)} سنة</span> : null}
            {order.patient?.fileNo != null ? <span>· رقم الملف {num(order.patient.fileNo)}</span> : null}
            {order.reportNo ? <span>· {heading} #{num(order.reportNo)}</span> : null}
            {/* at 390 the doctor goes on his own line: a name that does not fit the row breaks inside
                itself, and «د. كريم عبد» then «الله» is the same fault as the approval line's */}
            {order.doctor?.name ? (
              <span className="block w-full whitespace-nowrap sm:inline sm:w-auto">· {order.doctor.name}</span>
            ) : null}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-soft">
            {/* the clock travels with the date on the screen too: the draw time is what makes a fasting
                result usable, and a doctor should not have to print the paper to see it */}
            {/* each date keeps its clock on one line: a time orphaned under its date reads as a stray
                number, and the pair is the fact */}
            <span className="whitespace-nowrap">تاريخ الطلب {dayOf(order.orderedAt)} · {clock(order.orderedAt)}</span>
            {order.collectedAt && <span className="whitespace-nowrap">سحب العينة {dayOf(order.collectedAt)} · {clock(order.collectedAt)}</span>}
            {order.receivedAt && <span className="whitespace-nowrap">استلام المعمل {dayOf(order.receivedAt)} · {clock(order.receivedAt)}</span>}
            {order.releasedAt && <span className="whitespace-nowrap">تاريخ الإفراج {dayOf(order.releasedAt)} · {clock(order.releasedAt)}</span>}
          </div>
        </div>
        <div className="flex max-w-[55%] flex-col items-end gap-1">
          <Badge tone={order.released ? 'green' : 'amber'} shape={order.released ? 'pill' : 'outline'}>
            {order.released ? 'التقرير خرج' : 'لم يُعتمد بعد'}
          </Badge>
          {/* paper, but only for a report the lab has released: the print door refuses anything else */}
          {order.released && (
            <Link
              href={`/doctor/report/${params.id}`}
              className="whitespace-nowrap rounded-xl border border-line px-2.5 py-1 text-[11px] font-bold text-ink"
            >
              طباعة / PDF
            </Link>
          )}
        </div>
      </div>

      {!order.released && (
        <div className="rounded-xl border border-dashed border-line bg-canvas px-3 py-2 text-xs text-soft">
          لم يصدر التقرير من المعمل بعد. تظهر القيم هنا بعد اعتماده وإفراجه، لا قبل ذلك.
        </div>
      )}

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-y border-line text-xs text-soft">
            <th className="py-1 text-right font-bold">التحليل</th>
            <th className="py-1 text-right font-bold">النتيجة</th>
            <th className="py-1 text-right font-bold">الوحدة</th>
            <th className="py-1 text-right font-bold">المدى</th>
          </tr>
        </thead>
        <tbody>
          {order.tests.map((t: any) => (
            <tr key={t.id} className="border-b border-line">
              <td className="py-1.5 text-ink">{t.name}</td>
              <td className="py-1.5 font-mono text-ink">
                {t.result?.pending ? <span className="text-soft">قيد الاعتماد</span> : t.result ? num(t.result.value ?? '—') : <span className="text-soft">—</span>}
              </td>
              <td className="py-1.5 font-mono text-ink" dir="ltr">{t.result?.unit ?? t.unit ?? '—'}</td>
              <td className="py-1.5 font-mono text-soft" dir="ltr">
                {t.result && !t.result.pending && (t.result.rangeLow != null || t.result.rangeHigh != null)
                  ? `${num(t.result.rangeLow ?? '')}–${num(t.result.rangeHigh ?? '')}`
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* the approval belongs with the sentence it is evidence for, not in the identity header: at 390 a
          narrow column broke the approver's name in half, and a name is not a thing to break */}
      {order.released && (
        <div className="mb-1 text-[11px] text-soft">
          اعتمده {order.approvedBy ?? '—'}
          {order.approvedAt ? ` · ${dayOf(order.approvedAt)} · ${clock(order.approvedAt)}` : ''}
        </div>
      )}
      <div className="text-[11px] text-soft">المعمل هو من يعتمد التقرير ويُفرجه. والطبيب يقرأ ما صدر فقط.</div>
    </div>
  );
}
