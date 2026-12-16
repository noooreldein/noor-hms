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
import { transliterate } from '@/lib/lab/transliterate';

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

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/**
 * The English half of the document gets English time. «12:15 م» inside an English
 * sentence is an Arabic word in an English line, and it reads as a document assembled
 * from two sources rather than written for both readers.
 */
function stampEn(iso: string | null, timeZone: string): string {
  if (!iso) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: true,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  const hour = Number(get('hour'));
  const suffix = get('dayPeriod').toUpperCase().includes('PM') ? 'PM' : 'AM';
  return `${get('day')}/${get('month')}/${get('year')} ${hour}:${get('minute')} ${suffix}`;
}

/** One numeral system per document, decided by the lab's setting. */
function digits(text: string, style: string): string {
  if (style !== 'ARABIC_INDIC') return text;
  return text.replace(/[0-9]/g, d => ARABIC_DIGITS[Number(d)]);
}

/**
 * A time as the lab's clock shows it. The lab's own timezone, not the browser's:
 * a report printed from a laptop set to UTC must still say 11:52 م.
 */
function stamp(iso: string | null, style: string, timeZone: string): string {
  if (!iso) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: true,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  const hour = Number(get('hour'));
  const suffix = get('dayPeriod').toUpperCase().includes('PM') ? 'م' : 'ص';
  const text = `${get('day')}/${get('month')}/${get('year')} ${hour}:${get('minute')} ${suffix}`;
  return digits(text, style);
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

  const style: string = data.lab.numeralStyle ?? 'LATIN';
  const tz: string = data.lab.timezone ?? 'Africa/Cairo';
  const fmt = (iso: string | null) => stamp(iso, style, tz);
  const fmtEn = (iso: string | null) => stampEn(iso, tz);
  const criticalLines = data.lines.filter((l: any) => l.alert);
  const panic = criticalLines.length > 0;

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
            <div className="mt-1 text-[11px] text-soft">
              رقم التقرير: <span dir="ltr" className="font-mono font-bold">{digits(String(data.order.reportNo ?? '—'), style)}</span>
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
            <span dir="ltr" className="font-mono text-ink">{fmt(data.order.orderedAt)}</span>
          </div>
          <div>
            <span className="text-soft">تاريخ الإفراج: </span>
            <span dir="ltr" className="whitespace-nowrap font-mono text-ink">
              {data.order.releasedAt ? fmt(data.order.releasedAt) : 'لم يُفرج بعد'}
            </span>
          </div>
        </div>

        {panic && (
          <div className="mt-3 rounded-xl border border-bad-ink/30 bg-bad-fill px-3 py-2 text-bad-ink">
            {criticalLines.map((l: any, i: number) => {
              const a = l.alert;
              return (
                <div key={i} className="text-xs">
                  <span className="font-extrabold">قيمة حرجة — {l.testName}: </span>
                  {a.acknowledgedAt ? (
                    <>
                      تم إبلاغ {data.order.doctorName ?? 'الطبيب المسؤول'} الساعة {fmt(a.acknowledgedAt)}
                      {a.acknowledgedByName ? ` — سجّلها ${a.acknowledgedByName}` : ''}
                      {a.acknowledgedNote ? ` · ${a.acknowledgedNote}` : ''}
                    </>
                  ) : (
                    <span className="font-extrabold">لم يتم الإبلاغ بعد — التنبيه مفتوح</span>
                  )}
                </div>
              );
            })}
            <div className="mt-0.5 text-[11px]" dir="ltr">
              {criticalLines.map((l: any, i: number) => (
                <div key={i}>
                  {l.alert.acknowledgedAt
                    ? `Critical value — ${l.testNameEn || l.testName}: ${transliterate(data.order.doctorName) || 'responsible clinician'} notified at ${fmtEn(l.alert.acknowledgedAt)}${l.alert.acknowledgedByName ? `, recorded by ${transliterate(l.alert.acknowledgedByName)}` : ''}.`
                    : `Critical value — ${l.testNameEn || l.testName}: NOT YET COMMUNICATED (alert open).`}
                </div>
              ))}
            </div>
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

        <div className="mt-2 text-[10px] text-soft" dir="ltr">
          {data.lines.map((l: any, i: number) => (
            <div key={i}>
              {l.testNameEn || l.testName}: entered by {l.source === 'INSTRUMENT'
                ? `instrument${l.instrumentName ? ` (${l.instrumentName})` : ''}`
                : transliterate(l.enteredByName) || '—'}
              {' · '}authorised by {transliterate(l.authorisedByName) || '—'}
              {l.authorisationPolicy ? ` (${l.authorisationPolicy === 'SELF' ? 'single authoriser' : 'second person'})` : ''}
              {' '}on {fmtEn(l.authorisedAt)}
            </div>
          ))}
        </div>

        {data.specimens?.length > 0 && (
          <div className="mt-3 text-[11px] text-soft">
            العينات:{' '}
            {data.specimens.map((sp: any, i: number) => (
              <span key={i} className="ms-2">
                <span dir="ltr" className="font-mono font-bold text-ink">{sp.barcode}</span>
                <span className="ms-1">({sp.type}{sp.container ? ` · ${sp.container}` : ''})</span>
              </span>
            ))}
          </div>
        )}

        <div className="mt-4 grid gap-1 border-t border-line pt-3 text-[11px] text-soft sm:grid-cols-2">
          {data.lines.filter((l: any) => l.enteredByName || l.authorisedByName).map((l: any, i: number) => (
            <div key={i} className="sm:col-span-2">
              <span className="font-bold text-ink">{l.testName}:</span>{' '}
              {/* a machine is named as a machine: a reader must be able to tell whether a
                  person or an analyser produced the number */}
              كتبها {l.source === 'INSTRUMENT'
                ? `جهاز التحليل${l.instrumentName ? ` (${l.instrumentName})` : ''}`
                : l.enteredByName ?? '—'} · اعتمدها {l.authorisedByName ?? '—'}
              {l.authorisationPolicy ? ` (${POLICY[l.authorisationPolicy] ?? l.authorisationPolicy})` : ''}
              {' '}· <span dir="ltr" className="font-mono">{fmt(l.authorisedAt)}</span>
            </div>
          ))}
        </div>

        <div className="mt-4 border-t border-line pt-2 text-[10px] text-soft">
          {data.order.releasedAt ? (
            <>
              <div>هذا التقرير صادر عن {data.lab.name} وأُفرج عنه إلكترونياً في {fmt(data.order.releasedAt)}. أي تعديل بعد الإفراج يظهر كتقرير معدَّل ويحمل سببه.</div>
              <div className="mt-0.5" dir="ltr">Released electronically on {fmtEn(data.order.releasedAt)}. Any amendment after release is marked as such.</div>
            </>
          ) : (
            <>
              <div>النتائج معتمدة ولم تُفرج بعد — لا يُسلَّم هذا التقرير للمريض قبل الإفراج.</div>
              <div className="mt-0.5" dir="ltr">Authorised but not yet released — not for issue to the patient.</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
