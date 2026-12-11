/**
 * Server-side view of the license this copy runs under.
 *
 * Used by route handlers to enforce what the plan allows (seats today, more as
 * the packages grow). Reading the header keeps the app stateless: the gate
 * re-sends the signed payload on every request, so an extension or a revocation
 * takes effect immediately with no restart.
 */
import { headers } from 'next/headers';
import { decodeLicense, licenseActive, type MadarLicense } from './license-edge';

export function readLicense(): MadarLicense | null {
  const lic = decodeLicense(headers().get('x-madar-license'));
  return lic && licenseActive(lic) ? lic : null;
}

/** A payload arrived but it is expired: the copy is licensed, just not any more.
 *  Different from "no license at all", which is a dev/test copy and stays open. */
function expiredLicense(): boolean {
  const raw = headers().get('x-madar-license');
  if (!raw) return false;
  const lic = decodeLicense(raw);
  return !!lic && !licenseActive(lic);
}

export function seatLimit(): number | null {
  if (expiredLicense()) return 0;
  const lic = readLicense();
  if (!lic) return null;
  return lic.plan.limits.seats ?? null;
}

/** Invoices this plan may create per calendar month (null = no cap). */
export function invoiceLimit(): number | null {
  if (expiredLicense()) return 0;
  const lic = readLicense();
  if (!lic) return null;
  return lic.plan.limits.invoices ?? null;
}

/** The refusal message when a clinic has used up its monthly invoices, else null. */
export function invoiceQuotaError(used: number): string | null {
  const cap = invoiceLimit();
  if (cap === null) return null;
  if (used < cap) return null;
  const label = planName();
  return `الباقة ${label ? `(${label}) ` : ''}بتسمح بـ ${cap} فاتورة في الشهر، ووصلت للحد. ارفع الباقة عشان تصدر فواتير أكتر.`;
}

export function hasFeature(feature: string): boolean {
  if (expiredLicense()) return false;
  const lic = readLicense();
  if (!lic) return true;
  return lic.plan.features.includes(feature);
}

export function planName(): string {
  return readLicense()?.plan.name_ar || '';
}

/** Arabic sentence for a blocked feature, used by API errors and the UI. */
export function featureBlockedMessage(feature: string, label: string): string {
  const name = feature;
  return `«${name}» مش ضمن الباقة ${label ? `(${label})` : 'الحالية'}. ارفع الباقة عشان تفتحها.`;
}
