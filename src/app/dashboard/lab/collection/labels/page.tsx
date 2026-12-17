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
import { Ref } from '@/components/Ref';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/client';
import { Barcode } from '@/components/ui/Barcode';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { PersonName } from '@/components/PersonName';

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

function digits(text: string, style: string): string {
  if (style !== 'ARABIC_INDIC') return text;
  return text.replace(/[0-9]/g, d => ARABIC_DIGITS[Number(d)]);
}

/** dd/mm/yyyy, the one date format on paper in this product. */
function paperDay(iso: string, style: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return digits(`${d}/${m}/${y}`, style);
}

export default function LabelsPage() {
  const params = useSearchParams();
  const day = params.get('day') ?? new Date().toISOString().slice(0, 10);
  const collector = params.get('collector') ?? '';
  const [data, setData] = useState<any>(null);
  const style: string = data?.numeralStyle ?? 'LATIN';
  // the site that drew the tube: once a sample travels from a branch to the central lab the sticker
  // has to say where it came from, or a loose tube in a rack belongs to nobody
  const site: string = data?.site ?? '';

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
        <div>ملصقات الأنابيب — <span className="font-mono">{paperDay(day, style)}</span></div>
        <div>{collector ? `الفني: ${collector}` : 'كل الفنيين'} · {arabicCount(labels.length, COUNTS.sample)}</div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {labels.map((l: any) => (
          <div key={`${l.visit.id}-${l.barcode}`} className="rounded border border-line p-2">
            {/* a tube sticker has to survive the trip: patient, accession, tube type and the date
                the sample was taken. The visit window is spent space once the tube is drawn. */}
            <div className="mb-0.5 flex items-center justify-between gap-2 text-[9px] text-soft">
              <span className="min-w-0 truncate font-bold">{site}</span>
              <span className="shrink-0 font-mono">{paperDay(l.visit.windowStart, style)}</span>
            </div>
            <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
              <PersonName name={l.visit.patient.name} className="min-w-0 font-bold text-ink" />
              <Ref className="shrink-0 rounded bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink" value={l.container ?? '—'} />
            </div>
            <Barcode value={l.barcode} height={38} width={1.5} />
            <div className="mt-1 text-center font-mono text-[10px] font-bold text-ink"><Ref value={l.barcode} /></div>
          </div>
        ))}
      </div>

      {!labels.length && <div className="py-10 text-center text-sm text-soft">لا توجد أنابيب مسجلة في هذا اليوم</div>}
      {!!unlabelled.length && (
        <div className="mt-3 rounded border border-dashed border-line p-2 text-[10px] text-soft">
          زيارات غير مسندة، بلا ملصقات بعد: {unlabelled.map((v: any) => v.patient.name).join(' · ')} —
          الملصقات بتتولد لحظة الإسناد.
        </div>
      )}
    </div>
  );
}
