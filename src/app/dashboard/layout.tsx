'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Sidebar } from '@/components/dashboard/Sidebar';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [clinicName, setClinicName] = useState<string | null>(null);

  useEffect(() => {
    api('/api/settings').then(d => setClinicName(d.clinic.name)).catch(() => setClinicName(''));
  }, []);

  if (clinicName === null) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">جاري التحميل...</div>;
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar clinicName={clinicName || 'عيادتك'} />
      <main className="flex-1 p-6 md:p-8">{children}</main>
    </div>
  );
}
