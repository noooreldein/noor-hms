'use client';
/**
 * The stock count sheet.
 *
 * What a person carries to the shelf: every active item, its lots, what the system thinks is there,
 * and a blank column for what is actually on the shelf. The sheet does not decide anything — the
 * difference is entered as a count correction with a reason, so the ledger keeps both numbers.
 */
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { isoToDdMmYyyy, toArabicDigits } from '@/lib/format';

export default function CountSheetPage() {
  const [data, setData] = useState<{ supplies: any[]; site: { name: string; numeralStyle: string } | null } | null>(null);
  const [style, setStyle] = useState('LATIN');
  useEffect(() => {
    api('/api/lab/supplies')
      .then((r: any) => { setData(r); setStyle(r?.site?.numeralStyle ?? 'LATIN'); })
      .catch(() => setData({ supplies: [], site: null }));
  }, []);
  const num = (n: number | string) => (style === 'ARABIC_INDIC' ? toArabicDigits(n) : String(n));
  const today = isoToDdMmYyyy(new Date().toISOString());
  const supplies = (data?.supplies ?? []).filter((s: any) => s.active);
  const expired = supplies.reduce((n: number, s: any) => n + (s.lots ?? []).filter((l: any) => l.state === 'EXPIRED').length, 0);
  const rows = supplies.flatMap((s: any) => (s.lots.length ? s.lots.map((l: any) => ({ s, l })) : [{ s, l: null }]));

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
        <a href="/dashboard/lab/supplies" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</a>
        <button onClick={() => window.print()} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink">طباعة / PDF</button>
      </div>
      <div className="mb-2 flex items-start justify-between border-b border-line pb-2">
        <div>
          <div className="text-base font-extrabold text-ink">ورقة جرد المخزون</div>
          <div className="text-xs text-soft">{data?.site?.name ?? ''}</div>
        </div>
        <div className="text-xs text-soft">{style === 'ARABIC_INDIC' ? toArabicDigits(today) : today}</div>
      </div>
      <div className="mb-2 text-[11px] text-soft">
        {arabicCount(rows.length, COUNTS.lot)} في {arabicCount(supplies.length, COUNTS.supply)}
        {!!expired && ` · ${arabicCount(expired, COUNTS.lot)} منتهي — بيتعد للاتلاف مش للاستخدام`}
      </div>
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-y border-line text-soft">
            <th className="w-6 py-1 text-right font-bold">#</th>
            <th className="py-1 text-right font-bold">الصنف</th>
            <th className="py-1 text-right font-bold">اللوط</th>
            <th className="py-1 text-right font-bold">ينتهي</th>
            <th className="py-1 text-right font-bold">في النظام</th>
            <th className="py-1 text-right font-bold">اللي على الرف</th>
            <th className="py-1 text-right font-bold">الفرق</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ s, l }: any, i: number) => (
            <tr key={l ? l.id : s.id} className="border-b border-line">
              <td className="py-1 font-mono">{num(i + 1)}</td>
              <td className="py-1 text-ink">
                <div>{s.nameAr}</div>
                <div className="font-mono text-[10px] text-soft" dir="ltr">{s.code}</div>
              </td>
              <td className="py-1 font-mono text-ink" dir="ltr">{l ? l.lotNo : '—'}</td>
              <td className="py-1 text-ink">
                {l?.expiresOn ? num(isoToDdMmYyyy(l.expiresOn)) : '—'}
                {l?.state === 'EXPIRED' && <span className="font-bold"> — منتهي</span>}
                {l?.state === 'SOON' && <span className="font-bold"> — ينتهي قريب</span>}
              </td>
              <td className="py-1 font-mono text-ink">{num(l ? l.onHand : s.onHand)} {s.unit}</td>
              <td className="py-1 text-soft">____________</td>
              <td className="py-1 text-soft">____________</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex gap-6 text-[10px] text-soft">
        <div className="flex-1 border-t border-line pt-1">اللي عدّ: ____________</div>
        <div className="flex-1 border-t border-line pt-1">اللي راجع: ____________</div>
      </div>
      <div className="mt-2 text-[10px] text-soft">
        الفرق بيتسجل تعديل جرد بسببه — الرقمين بيفضلوا في السجل.
      </div>
    </div>
  );
}
