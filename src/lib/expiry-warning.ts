/**
 * The renewal warning, as text.
 *
 * Same rules and the same wording as مدار سويت: a week out is a reminder, the
 * last day is an emergency, and the message always carries the licence code so
 * the clinic never has to go looking for it to ask for a renewal.
 *
 * Kept as a pure function so the thresholds are testable without a browser.
 */
import type { MadarLicense } from './license-edge';

export const RENEW_WARN_DAYS = 7;
export const SUPPORT_WHATSAPP = '201094708407';

const PRODUCT_LABEL: Record<string, string> = {
  'madar-suite': 'مدار سويت',
  'madar-hms': 'مدار HMS',
  'madar-platform': 'منصة مدار',
};

export type RenewalWarning = {
  /** 'soon' = a week out, 'urgent' = tomorrow or the last day */
  tone: 'soon' | 'urgent';
  text: string;
  code: string;
  expires_on: string;
};

function dateAr(iso: string): string {
  const p = String(iso || '').split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(iso || '');
}

export function renewalWarning(lic: MadarLicense | null): RenewalWarning | null {
  if (!lic) return null;
  const days = Number(lic.days_remaining);
  if (!Number.isFinite(days) || days > RENEW_WARN_DAYS) return null;

  const product = PRODUCT_LABEL[lic.product] ?? lic.product;
  const lastDay = days <= 1;
  const tomorrow = days === 2;
  const when = lastDay
    ? `النهاردة آخر يوم في اشتراك ${product}`
    : tomorrow
      ? 'باقي يوم واحد على آخر يوم في الاشتراك'
      : `باقي ${days} أيام على آخر يوم في الاشتراك (${dateAr(lic.expires_on)})`;
  const advice = lastDay
    ? 'بعد كده النسخة بتقف لحد ما يتجدد الاشتراك. بياناتك كلها محفوظة ومش هتتمسح.'
    : 'الاشتراك بيتجدد من غير أي حاجة تتوقف، وبنفس بياناتك.';

  return {
    tone: lastDay || tomorrow ? 'urgent' : 'soon',
    text: `${when} — ${advice} كود الترخيص: ${lic.code}`,
    code: lic.code,
    expires_on: lic.expires_on,
  };
}

/** The renewal message, with the code already in it. */
export function renewLink(lic: MadarLicense | null): string {
  const parts = ['مرحباً مدار، عايز أجدّد اشتراك النسخة'];
  if (lic) {
    parts.push(`— الكود ${lic.code}`);
    parts.push(`— الباقة ${lic.plan.name_ar} (${PRODUCT_LABEL[lic.product] ?? lic.product})`);
    parts.push(`— ينتهي في ${lic.expires_on}`);
  }
  return `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(parts.join(' '))}`;
}
