import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { LicenseBanner } from '@/components/dashboard/LicenseBanner';
import { readLicense } from '@/lib/license';
import { fmtDate } from '@/lib/dates';

/**
 * The licence state is read here, on the server, from the signed header the gate
 * sends — the same source the renewal banner uses. The sidebar gets a string, not
 * a claim: a footer that asserts «حساب مفعّل» without reading anything is a lie
 * that only shows up when a licence lapses.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const lic = readLicense();
  const licenceLabel = lic
    ? `مرخّص حتى ${fmtDate(lic.expires_on)}`
    : 'نسخة بدون ترخيص — للاستخدام المحلي';
  return (
    <DashboardShell banner={<LicenseBanner />} licenceLabel={licenceLabel}>
      {children}
    </DashboardShell>
  );
}
