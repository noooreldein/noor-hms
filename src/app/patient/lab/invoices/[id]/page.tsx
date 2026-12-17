'use client';
/**
 * One bill, as the patient reads it.
 *
 * The same arithmetic the receipt uses: the desk's subtotal, any discount with its reason and who
 * gave it, the total, what has been paid and what is left. No figure is computed here.
 */
import { useEffect, useState } from 'react';
import { Money } from '@/components/Money';
import { Ref } from '@/components/Ref';
import { useParams } from 'next/navigation';
import { Badge } from '@/components/ui/Badge';
import { isoToDdMmYyyy, toArabicDigits } from '@/lib/format';
import { fmtEGP } from '@/lib/money';
import { Phone } from '@/components/Phone';

export default function PatientLabInvoicePage() {
  const params = useParams<{ id: string }>();
  const [inv, setInv] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/patient/lab/invoices/${params.id}`)
      .then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'تعذر تحميل الفاتورة'); return r.json(); })
      .then(setInv).catch(e => setError(e.message));
  }, [params.id]);

  const style: string = inv?.lab?.numeralStyle ?? 'LATIN';
  const num = (n: number | string) => (style === 'ARABIC_INDIC' ? toArabicDigits(n) : String(n));
  const day = (iso: string | null | undefined) => {
    if (!iso) return '—';
    const d = isoToDdMmYyyy(iso);
    return style === 'ARABIC_INDIC' ? toArabicDigits(d) : d;
  };
  const money = (minor: number) => {
    const text = fmtEGP(minor);
    return style === 'ARABIC_INDIC' ? toArabicDigits(text) : text;
  };

  if (error) return <div className="p-6 text-sm font-bold text-bad-ink">{error}</div>;
  if (!inv) return <div className="p-6 text-sm text-soft">جاري التحميل...</div>;

  const paid = inv.payments.reduce((sum: number, p: any) => sum + p.amountMinor, 0);

  return (
    <div className="mx-auto max-w-[820px] space-y-3 p-4">
      <div className="flex items-start justify-between gap-3 border-b border-line pb-2">
        <div>
          <h1 className="text-base font-extrabold text-ink">{inv.lab?.name}</h1>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-soft">
            <Ref value={inv.number} className="font-mono" />
            <span>تاريخ الإصدار {day(inv.issuedAt)}</span>
            {inv.order?.reportNo != null && <span>طلب #{num(inv.order.reportNo)}</span>}
          </div>
        </div>
        <Badge tone={inv.balanceMinor > 0 ? 'amber' : 'green'} shape={inv.balanceMinor > 0 ? 'outline' : 'pill'}>
          {inv.balanceMinor > 0 ? 'غير مسددة' : 'مسددة'}
        </Badge>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-soft">
            <th className="py-1.5 text-start font-semibold">التحليل</th>
            <th className="py-1.5 text-start font-semibold">السعر</th>
          </tr>
        </thead>
        <tbody>
          {inv.order.lines.map((l: any) => (
            <tr key={l.id} className="border-b border-line/60">
              <td className="py-1.5">{l.nameArSnapshot ?? '—'}</td>
              <td className="py-1.5 whitespace-nowrap"><Money minor={l.priceMinor} style={style} /></td>
            </tr>
          ))}
          {inv.order.homeCollection && (
            <tr className="border-b border-line/60">
              <td className="py-1.5">زيارة منزلية</td>
              <td className="py-1.5 whitespace-nowrap"><Money minor={inv.order.homeFeeMinor} style={style} /></td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="space-y-1 rounded-xl border border-line bg-surface px-3 py-2 text-sm">
        <div className="flex justify-between"><span className="text-soft">الإجمالي</span><span><Money minor={inv.subtotalMinor} style={style} /></span></div>
        {inv.discountMinor > 0 && (
          <div className="flex justify-between">
            <span className="text-soft">خصم{inv.discountReason ? ` — ${inv.discountReason}` : ''}{inv.discountByName ? ` (${inv.discountByName})` : ''}</span>
            <span>− <Money minor={inv.discountMinor} style={style} /></span>
          </div>
        )}
        {inv.taxMinor > 0 && (
          <div className="flex justify-between"><span className="text-soft">ضريبة</span><span><Money minor={inv.taxMinor} style={style} /></span></div>
        )}
        {inv.payerShareMinor > 0 && (
          <div className="flex justify-between"><span className="text-soft">يتحملها {inv.payerName ?? 'جهة أخرى'}</span><span><Money minor={inv.payerShareMinor} style={style} /></span></div>
        )}
        <div className="flex justify-between border-t border-line pt-1 font-semibold"><span>المطلوب منك</span><span><Money minor={inv.patientShareMinor} style={style} /></span></div>
        <div className="flex justify-between"><span className="text-soft">المدفوع</span><span><Money minor={paid} style={style} /></span></div>
        <div className="flex justify-between font-bold"><span>المتبقي</span><span><Money minor={inv.balanceMinor} style={style} /></span></div>
      </div>

      {inv.payments.length > 0 && (
        <div className="space-y-1">
          <div className="text-xs font-semibold text-soft">الإيصالات</div>
          {inv.payments.map((p: any) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm">
              <Ref value={p.receiptNo} className="font-mono text-xs text-soft" />
              <span>{p.methodLabel}</span>
              <span className="whitespace-nowrap"><Money minor={p.amountMinor} style={style} /></span>
              <span className="text-xs text-soft">{day(p.receivedAt)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="border-t border-line pt-2 text-xs text-soft">
        للاستفسار عن الفاتورة، تواصل مع المعمل{inv.lab?.phone ? ' على ' : ''}{inv.lab?.phone && <Phone value={num(inv.lab.phone)} />}.
      </div>
    </div>
  );
}
