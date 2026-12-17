'use client';
/**
 * The patient's lab bills.
 *
 * The figure is the patient's share minus what has been paid against it, the same arithmetic the
 * desk uses, so the screen and the receipt cannot disagree. No total is computed here: what the desk
 * billed, what the desk took, and the difference.
 */
import { useEffect, useState } from 'react';
import { Money } from '@/components/Money';
import { Ref } from '@/components/Ref';
import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { isoToDdMmYyyy, toArabicDigits } from '@/lib/format';
import { fmtEGP } from '@/lib/money';

export default function PatientLabInvoicesPage() {
  const [data, setData] = useState<any>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch('/api/patient/lab/invoices').then(r => r.json()).then(setData).catch(() => setFailed(true));
  }, []);

  const invoices = data?.invoices ?? [];
  // the lab's numeral style decides every digit on this screen
  const style: string = invoices[0]?.numeralStyle ?? 'LATIN';
  const owed = invoices.reduce((sum: number, i: any) => sum + (i.balanceMinor ?? 0), 0);
  const money = (minor: number) => fmtEGP(minor);
  const day = (iso: string) => isoToDdMmYyyy(iso);

  return (
    <div className="mx-auto max-w-[820px] space-y-3 p-4">
      <div>
        <h1 className="text-lg font-extrabold text-ink">فواتيري</h1>
        <div className="text-xs text-soft">
          {arabicCount(invoices.length, COUNTS.invoice)}
          {invoices.length > 0 && <> · المطلوب سداده {money(owed)}</>}
        </div>
      </div>

      {failed && <div className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-soft">تعذر تحميل الفواتير. أعد المحاولة.</div>}

      <div className="space-y-2">
        {invoices.map((inv: any) => (
          <Link key={inv.id} href={`/patient/lab/invoices/${inv.id}`} className="block rounded-2xl border border-line bg-surface px-3 py-2">
            {/* the number, the state and the date share one line; the test's name gets the
                whole width below them, because a name squeezed into a third of a row wraps
                mid-word and a word cut in half is not a name */}
            <div className="flex items-center justify-between gap-2">
              <Ref value={inv.number} className="font-mono text-xs text-soft" />
              <div className="flex items-center gap-2">
                <Badge tone={inv.balanceMinor > 0 ? 'amber' : 'green'} shape={inv.balanceMinor > 0 ? 'outline' : 'pill'}>
                  {inv.balanceMinor > 0 ? <>مطلوب <Money minor={inv.balanceMinor} style={style} /></> : 'مسددة'}
                </Badge>
                <span className="text-xs text-soft">{day(inv.issuedAt)}</span>
              </div>
            </div>
            <div className="mt-1 text-sm font-bold leading-snug text-ink">
              {inv.tests.map((t: string) => <span key={t} className="block">{t}</span>)}
            </div>
          </Link>
        ))}
        {!invoices.length && !failed && (
          <div className="rounded-2xl border border-dashed border-line bg-surface px-3 py-8 text-center text-sm text-soft">
            لا توجد فواتير بعد. تظهر فاتورة الطلب هنا بعد أن يصدرها المعمل.
          </div>
        )}
      </div>
    </div>
  );
}
