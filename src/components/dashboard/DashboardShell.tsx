'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Sidebar } from '@/components/dashboard/Sidebar';
import { Reveal } from '@/components/ui/Reveal';
import { usePathname } from 'next/navigation';

/**
 * The client shell of the dashboard. The layout is a server component so it can
 * render the renewal banner from the signed licence header; everything that
 * needs state lives here.
 */
export function DashboardShell({ children, banner, licenceLabel }: { children: React.ReactNode; banner?: React.ReactNode; licenceLabel?: string }) {
  const [clinicName, setClinicName] = useState<string | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    api('/api/settings').then(d => setClinicName(d.clinic.name)).catch(() => setClinicName(''));
  }, []);

  if (clinicName === null) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-soft">جاري التحميل...</div>;
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar clinicName={clinicName || 'عيادتك'} licenceLabel={licenceLabel} />
      <main className="min-w-0 flex-1 p-3 sm:p-6 md:p-8">
        {banner}
        {/* one reveal per screen, keyed by route so a navigation replays it; the
            dashboard adds its own per-section stagger inside */}
        <Reveal key={pathname}>{children}</Reveal>
      </main>
    </div>
  );
}
