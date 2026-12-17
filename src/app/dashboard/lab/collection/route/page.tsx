'use client';
/**
 * The route sheet a collector carries.
 *
 * One collector's day, in the order they will drive it: stop number, window, address, phone, and
 * the tubes to take. It names no test and shows no value — the sheet is printed and it leaves the
 * lab, and at the time it is printed there is nothing to say yet.
 */
import { useEffect, useState } from 'react';
import { Ref } from '@/components/Ref';
import { Phone } from '@/components/Phone';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/client';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { Barcode } from '@/components/ui/Barcode';
import { PersonName } from '@/components/PersonName';

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

function digits(text: string, style: string): string {
  if (style !== 'ARABIC_INDIC') return text;
  return text.replace(/[0-9]/g, d => ARABIC_DIGITS[Number(d)]);
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** dd/mm/yyyy on paper, the way the screen writes it: one format per product, not one per page. */
function paperDay(day: string, style: string): string {
  const [y, m, d] = day.split('-');
  return digits(`${d}/${m}/${y}`, style);
}

export default function RouteSheetPage() {
  const params = useSearchParams();
  const day = params.get('day') ?? new Date().toISOString().slice(0, 10);
  const collector = params.get('collector') ?? '';
  const [data, setData] = useState<any>(null);
  const style: string = data?.numeralStyle ?? 'LATIN';

  useEffect(() => {
    api(`/api/lab/collection?day=${day}`)
      .then((res: any) => setData(res))
      .catch(() => setData({ visits: [] }));
  }, [day]);

  const visits = (data?.visits ?? []).filter((v: any) =>
    v.status !== 'RECEIVED' && (!collector || v.collectorName === collector),
  );

  return (
    <div className="mx-auto max-w-[820px]">
      <style jsx global>{`
        @media print {
          aside, nav, header, .no-print { display: none !important; }
          body { background: #fff !important; }
          .sheet { box-shadow: none !important; border: 0 !important; margin: 0 !important; max-width: none !important; }
        }
        @page { size: A4; margin: 12mm; }
      `}</style>

      <div className="no-print mb-3 flex items-center justify-between">
        <a href="/dashboard/lab/collection" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</a>
        <button onClick={() => window.print()} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink">طباعة / PDF</button>
      </div>

      <div className="sheet rounded-2xl border border-line bg-white p-6">
        <div className="mb-4 flex items-start justify-between border-b border-line pb-3">
          <div>
            <div className="text-lg font-extrabold">ورقة توزيع زيارات المنزل</div>
            <div className="text-xs text-soft">اليوم: <span className="font-mono">{paperDay(day, style)}</span></div>
          </div>
          <div className="text-left text-xs text-soft">
            {collector ? <>الفني: <span className="font-bold text-ink">{collector}</span></> : 'كل الفنيين'}
            <div>{arabicCount(visits.length, COUNTS.visit)}</div>
          </div>
        </div>

        {!visits.length && <div className="py-10 text-center text-sm text-soft">لا توجد زيارات في هذا اليوم</div>}

        <div className="divide-y divide-line">
          {visits.map((v: any, i: number) => (
            <div key={v.id} className="flex gap-3 py-3">
              <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-xs font-extrabold text-white">
                {v.routeOrder ?? i + 1}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-ink"><PersonName name={v.patient.name} /></div>
                <div className="text-xs text-soft">
                  {/* words, not a dash: a dash between two times in an RTL line is reordered, and «من … إلى …»
       is how a window is said out loud anyway */}
                  من <Ref className="font-mono" value={hhmm(v.windowStart)} /> إلى <Ref className="font-mono" value={hhmm(v.windowEnd)} />
                  {' · '}{v.address}
                </div>
                <div className="text-xs text-soft">
                  تليفون: <Phone className="font-mono" value={v.phone ?? '—'} />
                  {' · '}تقرير <span className="font-mono">{v.order.reportNo ?? '—'}</span>
                  {' · '}أنابيب: {v.order.tubes.join(' / ') || '—'}
                </div>
                {!!v.order.barcodes.length && (
                  <div className="mt-1 flex flex-wrap items-start gap-2">
                    {v.order.barcodes.map((b: any) => (
                      <div key={b.barcode} className="rounded border border-line px-1.5 py-1">
                        {/* the symbol carries the accession alone; the tube type sits beside it,
                            because a scanner reads the whole run and the lab matches on the
                            accession, not on «accession · tube» */}
                        <Barcode value={b.barcode} height={28} width={1.2} />
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[9px] text-soft">
                          <Ref className="font-mono" value={b.barcode} />
                          {b.container && <Ref className="font-bold text-ink" value={b.container} />}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="shrink-0 text-[10px] text-soft">{v.statusLabel}</div>
            </div>
          ))}
        </div>

        <div className="mt-4 border-t border-line pt-2 text-[10px] text-soft">
          ملصقات الأنابيب تُطبع من «ملصقات الأنابيب» في شاشة السحب — ورقة ملصقات منفصلة، ملصق لكل أنبوب، حتى يلصقها الفني على الأنبوب قبل ما يخرج.
          <br />
          هذه الورقة للتوزيع فقط — لا تحمل أي نتيجة أو قيمة. الأنابيب المطلوبة مذكورة، وتصدر النتائج من المعمل بعد السحب والاعتماد.
        </div>
      </div>
    </div>
  );
}
