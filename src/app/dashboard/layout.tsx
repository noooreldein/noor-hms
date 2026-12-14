import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { LicenseBanner } from '@/components/dashboard/LicenseBanner';
import { readLicense } from '@/lib/license';
import { fmtDate } from '@/lib/dates';
import { DEMO_NOTICE, PUBLIC_DEMO } from '@/lib/demo';

/**
 * The licence state is read here, on the server, from the signed header the gate
 * sends — the same source the renewal banner uses. The sidebar gets a string, not
 * a claim: a footer that asserts «حساب مفعّل» without reading anything is a lie
 * that only shows up when a licence lapses.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const lic = readLicense();
  // A demo build has no gate and therefore no licence, and the fallback string («نسخة بدون
  // ترخيص») told a visitor the product was unlicensed. It is a demo: say what it is, in the
  // same words the other products' demo chip uses. A licensed copy still shows its end date,
  // and a copy run locally without a gate still says it is unlicensed, because there it is.
  const licenceLabel = PUBLIC_DEMO
    ? DEMO_NOTICE
    : lic
      ? `مرخّص حتى ${fmtDate(lic.expires_on)}`
      : 'نسخة بدون ترخيص — للاستخدام المحلي';
  return (
    <DashboardShell banner={<LicenseBanner />} licenceLabel={licenceLabel}>
      {children}
    </DashboardShell>
  );
}
