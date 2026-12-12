import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { LicenseBanner } from '@/components/dashboard/LicenseBanner';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <DashboardShell banner={<LicenseBanner />}>{children}</DashboardShell>;
}
