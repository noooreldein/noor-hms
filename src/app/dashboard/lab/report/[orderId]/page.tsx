'use client';
/**
 * The result report.
 *
 * This is the artefact the patient carries away and the document a lab may have to
 * defend: Arabic first, the English test name alongside it, every value with its unit
 * and the range it was judged against, and at the foot who entered it, who signed it,
 * when, and under which authorisation policy. A critical value is marked on the face
 * of the report, not left to be inferred from the number.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/client';

const FLAG_AR: Record<string, string> = {
  LOW: 'منخفض', HIGH: 'مرتفع', CRITICAL_LOW: 'منخفض بشكل خطير',
  CRITICAL_HIGH: 'مرتفع بشكل خطير', ABNORMAL: 'غير طبيعي', NORMAL: 'طبيعي',
};
const FLAG_EN: Record<string, string> = {
  LOW: 'L', HIGH: 'H', CRITICAL_LOW: 'LL', CRITICAL_HIGH: 'HH', ABNORMAL: 'A', NORMAL: '',
};
const POLICY: Record<string, string> = {
  SELF: 'اعتماد شخصي', SECOND_PERSON: 'اعتماد شخص ثانٍ',
};

function age(birthDate: string | null): string {
  if (!birthDate) return '—';
  const b = new Date(birthDate);
  const now = new Date();
  let years = now.getFullYear() - b.getFullYear();
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) years -= 1;
  return `${years} سنة`;
}

function stamp(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString('ar-EG')} ${d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}`;
}

export default function ReportPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const [data, setData] = useState<any>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    api(`/api/lab/reports/${orderId}`).then(setData).catch(() => setMissing(true));
  }, [orderId]);

  if (missing) return <div className="text-sm text-bad-ink">الطلب غير موجود</div>;
  if (!data) return <div className="text-sm text-soft">جاري التحميل...</div>;

  const panic = data.lines.some((l: any) => l.flag === 'CRITICAL_LOW' || l.flag === 'CRITICAL_HIGH');

  // Two scripts on one line reorder each other, so each language gets its own line.
  return (
    <div className="mx-auto max-w-[820px]">
      {/* the print rules live with the document they print */}
      <style jsx global>{`
        @media print {
          aside, nav, header, .no-print { display: none !important; }
          body { background: #fff !important; }
          .report { box-shadow: none !important; border: 0 !important; margin: 0 !important; max-width: none !important; }
        }
        @page { size: A4; margin: 12mm; }
      `}</style>

      <div className="no-print mb-3 flex items-center justify-between">
        <Link href="/dashboard/lab/worklist" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</Link>
        <button onClick={() => window.print()} className="btn-primary btn-sm px-4">طباعة / PDF</button>
      </div>

      <div className="report rounded-2xl border border-line bg-surface p-6">
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <div className="text-lg font-extrabold text-ink">{data.lab.name}</div>
            <div className="text-xs text-soft">{data.lab.address}</div>
            <div className="text-xs text-soft" dir="ltr">{data.lab.phone}</div>
          </div>
          <div className="text-left">
            <div className="text-base font-extrabold text-ink">تقرير تحاليل طبية</div>
            <div className="text-[11px] uppercase tracking-wide text-soft">Laboratory Report</div>
            <div className="mt-1 text-[11px] text-soft" dir="ltr">
              #{data.order.id.slice(-8).toUpperCase()}
            </div>
          </div>
        </div>

        <div className="grid gap-2 border-b border-line py-3 text-xs sm:grid-cols-2">
          <div>
            <span className="text-soft">المريض: </span>
            <span className="font-bold text-ink">{data.patient.name}</span>
            <span className="text-soft"> · {data.patient.gender} · {age(data.patient.birthDate)}</span>
          </div>
          <div>
            <span className="text-soft">الطبيب المحوّل: </span>
            <span className="font-bold text-ink">{data.order.doctorName ?? '—'}</span>
          </div>
          <div>
            <span className="text-soft">تاريخ الطلب: </span>
            <span dir="ltr" className="font-mono text-ink">{stamp(data.order.orderedAt)}</span>
          </div>
          <div>
            <span className="text-soft">تاريخ الإفراج: </span>
            <span dir="ltr" className="font-mono text-ink">{stamp(data.order.releasedAt)}</span>
          </div>
        </div>

        {panic && (
          <div className="mt-3 rounded-xl border border-bad-ink/30 bg-bad-fill px-3 py-2 text-bad-ink">
            <div className="text-xs font-extrabold">يحتوي هذا التقرير على قيمة حرجة — تم إبلاغ الطبيب المسؤول.</div>
            <div className="mt-0.5 text-[11px]" dir="ltr">Critical value — clinician notified.</div>
          </div>
        )}

        <table className="mt-4 w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-right text-xs text-soft">
              <th className="py-1.5 pe-2 font-bold">التحليل</th>
              <th className="py-1.5 pe-2 font-bold">النتيجة</th>
              <th className="py-1.5 pe-2 font-bold">الوحدة</th>
              <th className="py-1.5 pe-2 font-bold">المدى الطبيعي</th>
              <th className="py-1.5 font-bold">الحالة</th>
            </tr>
          </thead>
          <tbody>
            {data.lines.map((l: any, i: number) => {
              const critical = l.flag === 'CRITICAL_LOW' || l.flag === 'CRITICAL_HIGH';
              return (
                <tr key={i} className={`border-b border-line/60 ${critical ? 'bg-bad-fill/50' : ''}`}>
                  <td className="py-2 pe-2">
                    <div className="font-bold text-ink">{l.testName}</div>
                    {l.testNameEn && <div className="text-[11px] text-soft" dir="ltr">{l.testNameEn}</div>}
                  </td>
                  <td className="py-2 pe-2">
                    <span dir="ltr" className={`font-mono text-base ${critical ? 'font-extrabold text-bad-ink' : 'text-ink'}`}>
                      {l.value ?? '—'}
                    </span>
                  </td>
                  <td className="py-2 pe-2 text-xs text-soft" dir="ltr">{l.unit ?? '—'}</td>
                  <td className="py-2 pe-2 text-xs text-soft" dir="ltr">
                    {l.rangeLow != null && l.rangeHigh != null ? `${l.rangeLow} – ${l.rangeHigh}` : '—'}
                  </td>
                  <td className="py-2 text-xs">
                    {l.flag && l.flag !== 'NORMAL'
                      ? <span className={`font-bold ${critical ? 'text-bad-ink' : 'text-warn-ink'}`}>
                          {FLAG_AR[l.flag] ?? l.flag} <span dir="ltr">({FLAG_EN[l.flag] ?? ''})</span>
                        </span>
                      : <span className="text-soft">طبيعي</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-4 grid gap-1 border-t border-line pt-3 text-[11px] text-soft sm:grid-cols-2">
          {data.lines.filter((l: any) => l.enteredByName || l.authorisedByName).map((l: any, i: number) => (
            <div key={i} className="sm:col-span-2">
              <span className="font-bold text-ink">{l.testName}:</span>{' '}
              كتبها {l.enteredByName ?? '—'} · اعتمدها {l.authorisedByName ?? '—'}
              {l.authorisationPolicy ? ` (${POLICY[l.authorisationPolicy] ?? l.authorisationPolicy})` : ''}
              {' '}· <span dir="ltr" className="font-mono">{stamp(l.authorisedAt)}</span>
            </div>
          ))}
        </div>

        <div className="mt-4 border-t border-line pt-2 text-[10px] text-soft">
          <div>هذا التقرير صادر عن {data.lab.name} ومعتمد إلكترونياً. أي تعديل بعد الإفراج يظهر كتقرير معدَّل ويحمل سببه.</div>
          <div className="mt-0.5" dir="ltr">Electronically authorised. Any amendment after release is marked as such.</div>
        </div>
      </div>
    </div>
  );
}
