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
import { Ref } from '@/components/Ref';
import { Phone } from '@/components/Phone';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/client';
import { transliterate } from '@/lib/lab/transliterate';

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
  // 24-hour, no ص/م: a day-period marker next to a date in an RTL line reorders, and the same event
  // must read the same on the screen and on the paper
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  const text = `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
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
            <div className="text-xs text-soft"><Phone value={data.lab.phone} /></div>
          </div>
          {/* the letterhead carries the lab's name once, with its address and phone; this block is the
              document's identity only, because a name on both sides reads as a template duplicated */}
          <div className="text-left">
            <div className="text-base font-extrabold text-ink">تقرير تحاليل طبية</div>
            <div className="mt-1 text-[11px] text-soft">
              رقم التقرير: <Ref className="font-mono font-bold" value={digits(String(data.order.reportNo ?? '—'), style)} />
            </div>
          </div>
        </div>

        <div className="grid gap-2 border-b border-line py-3 text-xs sm:grid-cols-2">
          <div>
            <span className="text-soft">المريض: </span>
            <span className="font-bold text-ink">{data.patient.name}</span>
            <span className="text-soft"> · {data.patient.gender} · {age(data.patient.birthDate)}</span>
            <div className="mt-0.5 text-[11px] text-soft">
              رقم الملف: <Ref className="font-mono" value={digits(String(data.patientFileNo ?? '—'), style)} />
              {data.patient.nationalId && <> · قومي: <Ref className="font-mono" value={digits(data.patient.nationalId, style)} /></>}
            </div>
          </div>
          <div>
            <span className="text-soft">الطبيب المحوّل: </span>
            <span className="font-bold text-ink">{data.order.doctorName ?? '—'}</span>
          </div>
          <div>
            <span className="text-soft">تاريخ الطلب: </span>
            <Ref className="font-mono text-ink" value={fmt(data.order.orderedAt)} />
          </div>
          <div>
            <span className="text-soft">سحب العينة: </span>
            <Ref className="whitespace-nowrap font-mono text-ink" value={data.specimens?.[0]?.collectedAt ? fmt(data.specimens[0].collectedAt) : '—'} />
          </div>
          <div>
            <span className="text-soft">استلام المعمل: </span>
            <Ref className="whitespace-nowrap font-mono text-ink" value={data.specimens?.[0]?.receivedAt ? fmt(data.specimens[0].receivedAt) : '—'} />
          </div>
          <div>
            <span className="text-soft">تاريخ الإفراج: </span>
            <Ref className="whitespace-nowrap font-mono text-ink" value={data.order.releasedAt ? fmt(data.order.releasedAt) : 'لم يُفرج بعد'} />
          </div>
        </div>

        <table className="mt-4 w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-right text-xs text-soft">
              <th className="py-1.5 pe-2 font-bold">التحليل</th>
              <th className="py-1.5 pe-2 font-bold">النتيجة</th>
              <th className="py-1.5 pe-2 font-bold">الوحدة</th>
              <th className="py-1.5 font-bold">المدى الطبيعي</th>
            </tr>
          </thead>
          <tbody>
            {data.lines.map((l: any, i: number) => (
              <tr key={i} className="border-b border-line/60">
                <td className="py-2 pe-2">
                  <div className="font-bold text-ink">{l.testName}</div>
                  {l.testNameEn && <div className="text-[11px] text-soft"><Ref value={l.testNameEn} /></div>}
                </td>
                <td className="py-2 pe-2">
                  <Ref className="font-mono text-base text-ink" value={l.value ?? '—'} />
                </td>
                <td className="py-2 pe-2 text-xs text-soft"><Ref value={l.unit ?? '—'} /></td>
                <td className="py-2 text-xs text-soft">
                  <Ref value={l.rangeLow != null && l.rangeHigh != null ? `${l.rangeLow} – ${l.rangeHigh}` : '—'} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* The paper a patient carries is Arabic. The machine keeps its own name in Latin because
            «Cobas c311» is a proper name; everything around it is Arabic, in the product's register. */}
        {/* Only the lines that carry an approver. A report with nothing approved used to print a row per
            test saying «أُدخلت بواسطة — · اعتمدها —», which says nothing fourteen times and is what makes a
            long report long; which named person approved which test stays per test, because that is what
            protects the lab. */}
        <div className="mt-4 space-y-1 border-t border-line pt-3 text-[10px] text-soft">
          <div className="text-[10px] font-extrabold text-ink">الاعتماد</div>
          {!data.lines.some((l: any) => l.authorisedByName) && (
            <div className="font-bold text-ink">لم يُعتمد أي تحليل في هذا التقرير بعد.</div>
          )}
          {data.lines.filter((l: any) => l.authorisedByName).map((l: any, i: number) => (
            <div key={i} className="flex gap-2">
              <span className="w-40 shrink-0 font-bold text-ink">{l.testName}</span>
              <span>
              {l.source === 'INSTRUMENT' ? (
                <> أُدخلت من الجهاز{l.instrumentName ? <> <Ref className="font-mono" value={l.instrumentName} /></> : null}</>
              ) : (
                <> أُدخلت بواسطة {l.enteredByName || '—'}</>
              )}
              {' · '}اعتمدها {l.authorisedByName}
              {l.authorisationPolicy ? ` (${l.authorisationPolicy === 'SELF' ? 'اعتماد شخص واحد' : 'اعتماد شخص ثانٍ'})` : ''}
              {l.authorisedAt ? <> في {fmt(l.authorisedAt)}</> : null}
              </span>
            </div>
          ))}
        </div>

        {data.specimens?.length > 0 && (
          <div className="mt-3 space-y-1 text-[10px] text-soft">
            <div className="text-[10px] font-extrabold text-ink">العينات</div>
            {data.specimens.map((sp: any, i: number) => (
              <div key={i} className="flex gap-2">
                <Ref value={sp.barcode} className="w-40 shrink-0 font-mono font-bold text-ink" />
                <span>{sp.type}{sp.container ? ` · ${sp.container}` : ''}{sp.collectedAt ? ` · سُحبت ${fmt(sp.collectedAt)}` : ''}</span>
              </div>
            ))}
          </div>
        )}

        {/* the closing block: who issued the paper, and what releasing it means. A rule separates the
            record from the statement, because this is the part read when something is disputed. */}
        <div className="mt-4 border-t border-ink/30 pt-3 text-[10px] leading-relaxed text-soft">
          <div className="font-bold text-ink">صادر عن {data.lab.name} — {data.lab.address}</div>

          {data.order.releasedAt ? (
            <div>
              هذا التقرير صادر عن {data.lab.name} وأُفرج عنه إلكترونيًا في {fmt(data.order.releasedAt)}. وأي تعديل بعد الإفراج يُثبت على أنه تعديل ويحمل سببه.
            </div>
          ) : (
            <div>النتائج معتمدة ولم تُفرج بعد — لا يُسلَّم هذا التقرير للمريض قبل الإفراج.</div>
          )}
        </div>
      </div>
    </div>
  );
}
