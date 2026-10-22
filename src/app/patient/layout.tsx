'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { api } from '@/lib/client';
import { PortalSidebar } from '@/components/patient/PortalSidebar';

const PUBLIC = ['/patient/login', '/patient/register', '/patient/doctors'];

export default function PatientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [name, setName] = useState<string | null>(null);
  const isPublic = PUBLIC.includes(pathname);

  useEffect(() => {
    if (isPublic) return;
    api('/api/patient/me').then(d => setName(d.name)).catch(() => setName(''));
  }, [isPublic]);

  if (!isPublic && name === null) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">جاري التحميل...</div>;
  }

  if (isPublic) return <>{children}</>;

  return (
    <div className="flex min-h-screen">
      <PortalSidebar name={name || 'مرحباً'} />
      <main className="flex-1 p-6 md:p-8">{children}</main>
    </div>
  );
}
