'use client';
/**
 * The patient's lab orders.
 *
 * Only what the lab was asked to run for this patient. The pill says whether a report is out, not
 * what is in it: an unreleased report has no values anywhere on this screen.
 */
import { useEffect, useState } from 'react';
import { Ref } from '@/components/Ref';
import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { isoToDdMmYyyy, toArabicDigits } from '@/lib/format';

const STATUS_AR: Record<string, string> = {
  ORDERED: 'في انتظار العينة',
  COLLECTED: 'تم سحب العينة',
  IN_LAB: 'في المعمل',
  IN_PROGRESS: 'قيد التنفيذ',
  RESULTED: 'تم إدخال النتيجة',
  AUTHORISED: 'تم الاعتماد',
  RELEASED: 'صدر التقرير',
  CANCELLED: 'ملغي',
};

export default function PatientLabOrdersPage() {
  const [data, setData] = useState<any>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch('/api/patient/lab/orders').then(r => r.json()).then(setData).catch(() => setFailed(true));
  }, []);

  const style: string = 'LATIN';
  const num = (n: number | string) => (style === 'ARABIC_INDIC' ? toArabicDigits(n) : String(n));
  const day = (iso: string) => {
    const d = isoToDdMmYyyy(iso);
    return style === 'ARABIC_INDIC' ? toArabicDigits(d) : d;
  };

  const orders = data?.orders ?? [];
  return (
    <div className="mx-auto max-w-[820px] space-y-3 p-4">
      <div>
        <h1 className="text-lg font-extrabold text-ink">تحاليل المعمل</h1>
        <div className="text-xs text-soft">{arabicCount(orders.length, COUNTS.order)}</div>
      </div>

      {failed && <div className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-soft">تعذر تحميل الطلبات. أعد المحاولة.</div>}

      <div className="space-y-2">
        {orders.map((o: any) => (
          <Link key={o.id} href={`/patient/lab/${o.id}`} className="block rounded-2xl border border-line bg-surface px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <Ref value={o.reportNo ? `#${o.reportNo}` : '—'} className="font-mono text-xs text-soft" />
              {/* A test's name is what the row is for: it wraps to a second line
                  rather than ending in an ellipsis. The longest name in the
                  catalogue is «هرمون الغدة الدرقية المنشط» and it must read whole. */}
              <span className="min-w-0 flex-1 text-sm font-bold leading-snug text-ink">
                {o.tests.map((t: string) => <span key={t} className="block">{t}</span>)}
              </span>
              <Badge tone={o.released ? 'green' : 'gray'} shape={o.released ? 'pill' : 'outline'}>
                {o.released ? 'صدر التقرير' : STATUS_AR[o.status] ?? o.status}
              </Badge>
              <span className="text-xs text-soft">{day(o.orderedAt)}</span>
            </div>
          </Link>
        ))}
        {!orders.length && !failed && (
          <div className="rounded-2xl border border-dashed border-line bg-surface px-3 py-8 text-center text-sm text-soft">
            لا توجد طلبات بعد. عندما يطلب الطبيب تحاليل، يظهر الطلب هنا وتظهر نتيجته بعد اعتماد المعمل.
          </div>
        )}
      </div>
    </div>
  );
}
