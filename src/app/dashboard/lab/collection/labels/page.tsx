'use client';
/**
 * The tube labels.
 *
 * A sticker sheet, not a route sheet: one label per tube, each carrying a scannable Code 128
 * symbol of the accession and the patient it belongs to. The route sheet says these are printed
 * separately, because a collector who has the route and not the labels cannot label a tube at the
 * door — and an unlabelled tube is a specimen nobody can trace.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/client';
import { Barcode } from '@/components/ui/Barcode';
import { arabicCount, COUNTS } from '@/lib/arabic-count';

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export default function LabelsPage() {
  const params = useSearchParams();
  const day = params.get('day') ?? new Date().toISOString().slice(0, 10);
  const collector = params.get('collector') ?? '';
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api(`/api/lab/collection?day=${day}`)
      .then((res: any) => setData(res))
      .catch(() => setData({ visits: [] }));
  }, [day]);

  const visits = (data?.visits ?? []).filter((v: any) =>
    v.status !== 'RECEIVED' && (!collector || v.collectorName === collector),
  );
  // only real accessions become labels: a placeholder is not something a scanner can read, and
  // handing a collector an unlabelled tube is worse than telling him it has no label yet
  const labels = visits.flatMap((v: any) => v.order.barcodes.map((b: any) => ({ ...b, visit: v })));
  const unlabelled = visits.filter((v: any) => !v.order.barcodes.length);

  return (
    <div className="mx-auto max-w-[820px]">
      <style jsx global>{`
        @media print {
          aside, nav, header, .no-print { display: none !important; }
          body { background: #fff !important; }
        }
        @page { size: A4; margin: 10mm; }
      `}</style>

      <div className="no-print mb-3 flex items-center justify-between">
        <a href="/dashboard/lab/collection" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</a>
        <button onClick={() => window.print()} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink">طباعة / PDF</button>
      </div>

      <div className="mb-3 flex items-center justify-between text-xs text-soft">
        <div>ملصقات الأنابيب — <span className="font-mono">{day}</span></div>
        <div>{collector ? `الفني: ${collector}` : 'كل الفنيين'} · {arabicCount(labels.length, COUNTS.sample)}</div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {labels.map((l: any) => (
          <div key={`${l.visit.id}-${l.barcode}`} className="rounded border border-line p-2">
            <div className="mb-1 flex items-center justify-between text-[10px] text-soft">
              <span className="font-bold text-ink">{l.visit.patient.name}</span>
              <span className="font-mono">{l.container ?? ''}</span>
            </div>
            <Barcode value={l.barcode} height={34} width={1.4} />
            <div className="mt-1 flex items-center justify-between text-[9px] text-soft">
              <span className="font-mono" dir="ltr">{l.barcode}</span>
              <span>من {hhmm(l.visit.windowStart)} إلى {hhmm(l.visit.windowEnd)}</span>
            </div>
          </div>
        ))}
      </div>

      {!labels.length && <div className="py-10 text-center text-sm text-soft">مفيش أنابيب متسجلة في اليوم ده</div>}
      {!!unlabelled.length && (
        <div className="mt-3 rounded border border-dashed border-line p-2 text-[10px] text-soft">
          زيارات لسه من غير ملصقات (اتسندت ولا لأ): {unlabelled.map((v: any) => v.patient.name).join(' · ')} —
          الملصقات بتتولد لحظة الإسناد.
        </div>
      )}
    </div>
  );
}
