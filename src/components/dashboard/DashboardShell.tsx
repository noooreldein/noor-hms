'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Sidebar } from '@/components/dashboard/Sidebar';

/**
 * The client shell of the dashboard. The layout is a server component so it can
 * render the renewal banner from the signed licence header; everything that
 * needs state lives here.
 */
export function DashboardShell({ children, banner }: { children: React.ReactNode; banner?: React.ReactNode }) {
  const [clinicName, setClinicName] = useState<string | null>(null);

  useEffect(() => {
    api('/api/settings').then(d => setClinicName(d.clinic.name)).catch(() => setClinicName(''));
  }, []);

  if (clinicName === null) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">جاري التحميل...</div>;
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar clinicName={clinicName || 'عيادتك'} />
      <main className="min-w-0 flex-1 p-3 sm:p-6 md:p-8">
        {banner}
        {children}
      </main>
    </div>
  );
}
