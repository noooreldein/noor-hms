'use client';
import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { api } from '@/lib/client';
import { PortalSidebar, PortalMobileNav } from '@/components/patient/PortalSidebar';
import { Reveal } from '@/components/ui/Reveal';

const PUBLIC = ['/patient/login', '/patient/register', '/patient/doctors', '/patient/verify'];

export default function PatientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [name, setName] = useState<string | null>(null);
  const [verified, setVerified] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const isPublic = PUBLIC.includes(pathname);

  const load = useCallback(() => {
    api<{ name: string; emailVerified: boolean }>('/api/patient/me')
      .then(d => { setName(d.name); setVerified(!!d.emailVerified); })
      .catch(() => setName(''));
  }, []);

  useEffect(() => {
    if (isPublic) return;
    load();
  }, [isPublic, load]);

  const resend = async () => {
    setSending(true);
    try { await api('/api/patient/auth/verify/request', { method: 'POST' }); setSent(true); }
    catch { setSent(false); }
    finally { setSending(false); }
  };

  if (!isPublic && name === null) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-soft">جاري التحميل...</div>;
  }

  if (isPublic) return <><Reveal key={pathname}>{children}</Reveal></>;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <PortalSidebar name={name || 'مرحباً'} />
      <PortalMobileNav />
      <main className="min-w-0 flex-1 p-4 md:p-8">
        {verified === false && (
          <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-warn bg-warn-fill px-4 py-3 text-sm text-warn-ink">
            <span>
              بريدك لسه مش مؤكد — التأكيد مطلوب قبل ما نقدر نربط حسابك بملفك الطبي في العيادة.
            </span>
            {sent ? (
              <span className="text-xs font-bold">بعتنالك رابط التأكيد على بريدك ✓</span>
            ) : (
              <button onClick={resend} disabled={sending}
                className="rounded-lg bg-warn px-3 py-1 text-xs font-bold text-primary-ink disabled:opacity-60">
                {sending ? 'جاري الإرسال...' : 'ابعت رابط التأكيد'}
              </button>
            )}
          </div>
        )}
        <Reveal key={pathname}>{children}</Reveal>
      </main>
    </div>
  );
}
