'use client';
import Link from 'next/link';
import { Ico } from '@/components/ui/Icon';

const ICONS: Record<string, string> = {
  overview: 'M3 13h8V3H3v10zm10 8h8V11h-8v10zM3 21h8v-6H3v6zm10-12h8V3h-8v6z',
  patients: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  calendar: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  doctor: 'M12 2v6m0 0a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 8v12M9 22h6M5 12H2m20 0h-3',
  rx: 'M18 2h-3a5 5 0 0 0-5 5c0 2 1 3 1 3l-6 6a2 2 0 1 0 3 3l6-6s1 1 3 1a5 5 0 0 0 0-10h-2M11 7l2 2m5-5-2 2',
  pharmacy: 'M12 2v20M2 12h20M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  invoice: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zM14 2v6h6M8 13h8m-8 4h5',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10z',
  reports: 'M3 3v18h18M7 15l3-4 3 3 5-7',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.06-.4.1-.8.1-1.2z',
};
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';

const NAV = [
  { href: '/dashboard', label: 'نظرة عامة', icon: 'overview' },
  { href: '/dashboard/patients', label: 'المرضى', icon: 'patients' },
  { href: '/dashboard/appointments', label: 'المواعيد', icon: 'calendar' },
  { href: '/dashboard/doctors', label: 'الأطباء', icon: 'doctor' },
  { href: '/dashboard/prescriptions', label: 'الروشتات', icon: 'rx' },
  { href: '/dashboard/pharmacy', label: 'الصيدلية', icon: 'pharmacy' },
  { href: '/dashboard/billing', label: 'الفواتير', icon: 'invoice' },
  { href: '/dashboard/messages', label: 'رسائل المرضى', icon: 'chat' },
  { href: '/dashboard/reports', label: 'التقارير', icon: 'reports' },
  { href: '/dashboard/settings', label: 'الإعدادات', icon: 'settings' },
];

export function Sidebar({ clinicName, licenceLabel }: { clinicName: string; licenceLabel?: string }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    const poll = () => api('/api/chat/unread').then(d => setUnread(d.unread)).catch(() => {});
    poll();
    const t = setInterval(poll, 8000);
    return () => clearInterval(t);
  }, []);
  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' });
    location.href = '/login';
  };
  return (
    // On a phone the same nav is a strip across the top: the desk works standing
    // up with a tablet, and a 240px sidebar leaves 150px of screen for the queue.
    <aside className="sticky top-0 z-30 flex w-full shrink-0 flex-col bg-inverse text-soft md:h-screen md:w-60">
      <div className="flex items-center gap-2.5 px-4 py-3 md:py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-600 font-extrabold text-primary-ink">M</div>
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-primary-ink">{clinicName}</div>
          <div className="text-[10px]">مدار HMS</div>
        </div>
        <button onClick={logout} aria-label="تسجيل الخروج"
          className="ms-auto rounded-lg border border-line/10 px-2.5 py-1.5 text-xs text-inverse-muted md:hidden">⏻</button>
      </div>
      <nav className="nav-strip flex w-full min-w-0 flex-1 gap-0.5 overflow-x-auto px-3 pb-2 md:flex-col md:overflow-y-auto md:pb-0 md:[mask-image:none]">
        {NAV.map(n => {
          const active = pathname === n.href;
          return (
            <Link key={n.href} href={n.href}
              className={`group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] transition ${active ? 'bg-primary-600 font-semibold text-primary-ink shadow-lg shadow-primary-600/25' : 'text-soft hover:bg-surface/5 hover:text-inverse-muted'}`}>
              <Ico d={ICONS[n.icon]} />
              <span>{n.label}</span>
              {n.href === '/dashboard/messages' && unread > 0 && (
                <span className="ms-auto rounded-full bg-bad px-1.5 text-[10px] font-bold text-primary-ink shadow-sm">{unread}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="mx-3 mb-4 hidden rounded-xl border border-line/10 bg-surface/5 p-3 md:block">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-500/30 text-sm font-bold text-primary-ink">م</div>
          <div className="min-w-0 grow">
            <div className="truncate text-xs font-semibold text-primary-ink">{clinicName}</div>
            {/* The licence state, read on the server from the signed header. It
                used to read «حساب مفعّل ✓» — a claim nothing computed. */}
            {licenceLabel && <div className="truncate text-[10px] text-inverse-muted">{licenceLabel}</div>}
          </div>
        </div>
        <button onClick={logout} className="mt-2.5 w-full rounded-lg bg-surface/5 px-3 py-1.5 text-[11px] text-inverse-muted transition hover:bg-bad/15 hover:text-bad-ink">
          ⏻ تسجيل الخروج
        </button>
      </div>
    </aside>
  );
}
