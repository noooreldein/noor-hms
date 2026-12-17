'use client';
/**
 * The manifest that travels with the box.
 *
 * It is the paper the branch and the central lab both sign: what left, with whom, and every barcode
 * in the box. It carries the accession, the patient and the tube — never a value. The last line says
 * what the document is for, so nobody has to know the rule: the box closes when every barcode has an
 * answer.
 */
import { useEffect, useState } from 'react';
import { Ref } from '@/components/Ref';
import { useParams } from 'next/navigation';
import { api } from '@/lib/client';
import { Barcode } from '@/components/ui/Barcode';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { isoToDdMmYyyy, toArabicDigits } from '@/lib/format';
import { ITEM_LABEL } from '@/lib/lab/transfer-labels';

const STATUS_AR = ITEM_LABEL;

export default function ManifestPage() {
  const params = useParams<{ id: string }>();
  const [t, setT] = useState<any>(null);
  const [style, setStyle] = useState('LATIN');

  useEffect(() => {
    api(`/api/lab/transfers/${params.id}`).then(setT as any).catch(() => setT(null));
    api('/api/lab/transfers').then((r: any) => setStyle(r?.site?.numeralStyle ?? 'LATIN')).catch(() => {});
  }, [params.id]);

  const day = (iso: string | null | undefined) => {
    const d = isoToDdMmYyyy(iso ?? null);
    return style === 'ARABIC_INDIC' ? toArabicDigits(d) : d;
  };
  const num = (n: number | string) => (style === 'ARABIC_INDIC' ? toArabicDigits(n) : String(n));
  /** When the tube was drawn: the central lab judges stability on arrival, and this is the only
      paper travelling with the box. 24-hour time, dd/mm/yyyy, the lab's numeral style. */
  const drawn = (iso: string | null | undefined) => {
    if (!iso) return '—';
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${day(iso)} ${num(hh)}:${num(mm)}`;
  };

  if (!t) return <div className="p-6 text-sm text-soft">جاري التحميل…</div>;
  const items = t.items ?? [];
  const unanswered = items.filter((i: any) => i.status === 'PACKED').length;

  return (
    <div className="mx-auto max-w-[820px]">
      <style jsx global>{`
        @media print {
          aside, nav, header, .no-print { display: none !important; }
          body { background: #fff !important; }
        }
        @page { size: A4; margin: 12mm; }
      `}</style>

      <div className="no-print mb-3 flex items-center justify-between">
        <a href="/dashboard/lab/transfers" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</a>
        <button onClick={() => window.print()} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink">طباعة / PDF</button>
      </div>

      <div className="mb-2 flex items-start justify-between gap-3 border-b border-line pb-2">
        <div>
          <div className="text-base font-extrabold text-ink">بيان تحويل عينات</div>
          <div className="text-xs text-soft">{t.fromBranch} ← {t.toLab}</div>
        </div>
        <div className="text-left text-xs text-soft">
          <div className="font-mono text-sm font-bold text-ink"><Ref value={t.number} /></div>
          <div>{day(t.packedAt)}</div>
        </div>
      </div>

      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-soft">
        <span>المصدر: {t.fromBranch}</span>
        <span>الوجهة: {t.toLab}</span>
        <span>الكوريير: {t.courier || '—'}</span>
        <span>جهّزه: {t.packedByName || '—'}</span>
        <span>{arabicCount(items.length, COUNTS.sample)}</span>
      </div>

      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-y border-line text-soft">
            <th className="w-6 py-1 text-right font-bold">#</th>
            <th className="py-1 text-right font-bold">الباركود</th>
            <th className="py-1 text-right font-bold">المريض</th>
            <th className="py-1 text-right font-bold">الأنبوب</th>
            <th className="py-1 text-right font-bold">وقت السحب</th>
            <th className="py-1 text-right font-bold">الحالة</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it: any, i: number) => (
            <tr key={it.id} className="border-b border-line align-top">
              <td className="py-1 font-mono">{num(i + 1)}</td>
              <td className="py-1">
                <Barcode value={it.barcode} height={26} width={1.2} />
                <div className="mt-0.5 font-mono text-[10px] font-bold text-ink"><Ref value={it.barcode} /></div>
              </td>
              <td className="py-1 text-ink">{it.specimen?.order?.patient?.name ?? '—'}</td>
              <td className="py-1 font-mono text-ink"><Ref value={it.specimen?.container ?? '—'} /></td>
              <td className="py-1 whitespace-nowrap text-ink">{drawn(it.specimen?.collectedAt)}</td>
              <td className="py-1 text-ink">{STATUS_AR[it.status] ?? it.status}{it.reason ? ` — ${it.reason}` : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 flex gap-6 text-[10px] text-soft">
        <div className="flex-1 border-t border-line pt-1">سلّم الصندوق: {t.packedByName || '____________'}</div>
        <div className="flex-1 border-t border-line pt-1">استلم في المعمل المركزي: ____________</div>
      </div>

      <div className="mt-2 text-[10px] text-soft">
        الصندوق ميقفلش غير لما كل باركود ياخد رد.
        {unanswered ? ` لسه من غير رد: ${num(unanswered)} من ${num(items.length)}.` : ' كل الباركودات ليها رد.'}
      </div>
    </div>
  );
}
