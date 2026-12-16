/**
 * License helpers that work in the edge runtime.
 *
 * A sold copy of Madar HMS always runs behind the Madar gate: the gate verifies
 * the ECDSA-signed license against the central service and forwards the signed
 * payload to this app as the `x-madar-license` header on every request. The app
 * never talks to the license service and never trusts anything the browser
 * sends, so plan limits cannot be edited from the client.
 *
 * When the header is missing (local development, tests, `next dev`) nothing is
 * enforced — the gate is what makes a copy licensed in the first place.
 */
import { IS_LAB } from './edition';

export type PlanLimits = { seats: number | null; branches: number | null; projects: number | null; invoices?: number | null };

export type LicensePlan = {
  id: string;
  name_ar: string;
  name_en: string;
  price?: number;
  currency?: string;
  limits: PlanLimits;
  features: string[];
};

export type MadarLicense = {
  product: string;
  license_id: string;
  code: string;
  plan: LicensePlan;
  customer: { name: string; company: string | null };
  starts_on: string;
  expires_on: string;
  days_remaining: number;
  install_id: string;
};

export const FEATURE_NAMES: Record<string, string> = {
  records: 'السجلات الطبية',
  appointments: 'المواعيد',
  invoices: 'الفواتير',
  patient_portal: 'بوابة المريض',
  queue: 'قائمة الانتظار',
  // the lab edition has no pharmacy, so it never names the feature: a licence
  // payload that mentions it is ignored rather than mapped to a module that
  // does not exist in this build
  ...(IS_LAB ? {} : { pharmacy: 'الصيدلية' }),
  ...(IS_LAB ? {} : { prescriptions: 'الروشتات' }),
  whatsapp: 'رسائل الواتساب',
  audit: 'سجل التدقيق',
};

/** Route prefixes that belong to a paid feature (first match wins). */
export const FEATURE_ROUTES: [string, string][] = [
  ['/api/queue', 'queue'],
  ['/dashboard/queue', 'queue'],
  ...(IS_LAB
    ? []
    : ([
        ['/api/dispenses', 'pharmacy'],
        ['/api/medicines', 'pharmacy'],
        ['/api/stock', 'pharmacy'],
        ['/dashboard/pharmacy', 'pharmacy'],
      ] as [string, string][])),
  ...(IS_LAB
    ? []
    : ([
        ['/api/prescriptions', 'prescriptions'],
        ['/dashboard/prescriptions', 'prescriptions'],
      ] as [string, string][])),
  ['/api/whatsapp', 'whatsapp'],
  ['/dashboard/whatsapp', 'whatsapp'],
  ['/api/admin/audit', 'audit'],
  ['/dashboard/audit', 'audit'],
];

/**
 * The license service signs every payload with its ECDSA key. Verifying it here
 * is what makes the limits real server-side: a client that hits this server
 * directly cannot invent a package, because it does not have the private key.
 */
const LICENSE_PUBLIC_PEM = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEWDWs20TZU9CG1hSXJOWbCN9YY0OG
YpNV72CK2o7lDd/hEOiml7OtwXNOoF/px3/ZteoD4q8xvwcWIGkeKwAc+g==
-----END PUBLIC KEY-----`;

let keyPromise: Promise<CryptoKey> | null = null;
function publicKey(): Promise<CryptoKey> {
  if (!keyPromise) {
    const b64 = LICENSE_PUBLIC_PEM.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    const bin = atob(b64);
    const raw = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
    keyPromise = crypto.subtle.importKey('spki', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  }
  return keyPromise;
}

function b64urlBytes(s: string): Uint8Array<ArrayBuffer> {
  const t = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const pad = t.length % 4 ? '='.repeat(4 - (t.length % 4)) : '';
  const bin = atob(t + pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** True when the license's last valid day is today or later (Africa/Cairo). */
export function licenseActive(lic: MadarLicense | null): boolean {
  if (!lic || !lic.expires_on) return false;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return lic.expires_on >= today;
}

/** Decode and verify a signed payload. Returns null on a bad signature, a wrong
 *  product or an expired subscription. */
export async function verifyLicense(payload: string | null | undefined, sig: string | null | undefined): Promise<MadarLicense | null> {
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await publicKey(), b64urlBytes(sig), b64urlBytes(payload));
    if (!ok) return null;
    const lic = decodeLicense(payload);
    if (!lic || !licenseActive(lic)) return null;
    return lic;
  } catch {
    return null;
  }
}

export function decodeLicense(raw: string | null | undefined): MadarLicense | null {
  if (!raw) return null;
  try {
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as MadarLicense;
    return parsed?.product === 'madar-hms' ? parsed : null;
  } catch {
    return null;
  }
}

export function featureForPath(pathname: string): string | null {
  for (const [prefix, feature] of FEATURE_ROUTES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return feature;
  }
  return null;
}

/** The feature this path needs but the current package does not include, if any. */
export function blockedFeature(lic: MadarLicense | null, pathname: string): string | null {
  if (!lic) return null;
  const feature = featureForPath(pathname);
  if (!feature) return null;
  return lic.plan.features.includes(feature) ? null : feature;
}

export function planLabel(lic: MadarLicense | null): string {
  return lic?.plan?.name_ar || 'الحالية';
}
