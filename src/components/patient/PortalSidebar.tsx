'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Ico, type IconName } from '@/components/ui/Icon';

// Glyphs like ◧ ⌕ ❤ ▤ render differently on every device and in their own
// colours; the portal uses the same stroked icon set as the desk.
const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: '/patient', label: 'الرئيسية', icon: 'home' },
  { href: '/patient/doctors', label: 'احجز دكتور', icon: 'search' },
  { href: '/patient/appointments', label: 'مواعيدي', icon: 'clock' },
  { href: '/patient/prescriptions', label: 'روشتاتي', icon: 'rx' },
  { href: '/patient/file', label: 'ملفي الطبي', icon: 'heart' },
  { href: '/patient/invoices', label: 'فواتيري', icon: 'receipt' },
  { href: '/patient/messages', label: 'رسائلي', icon: 'mail' },
];

export function PortalSidebar({ name }: { name: string }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    const poll = () => api('/api/chat/unread').then(d => setUnread(d.unread)).catch(() => {});
    poll();
    const t = setInterval(poll, 8000);
    return () => clearInterval(t);
  }, []);

  const logout = async () => {
    await api('/api/patient/auth/logout', { method: 'POST' });
    location.href = '/patient/login';
  };

  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-slate-900 text-slate-400 md:flex">
      <div className="flex items-center gap-2.5 px-4 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 font-extrabold text-white">M</div>
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-white">{name}</div>
          <div className="text-[10px]">بوابة المريض — مدار HMS</div>
        </div>
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3">
        {NAV.map(n => {
          const active = pathname === n.href;
          return (
            <Link key={n.href} href={n.href}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] transition ${active ? 'bg-emerald-600 font-semibold text-white' : 'hover:bg-white/5 hover:text-slate-200'}`}>
              <Ico name={n.icon} />{n.label}
              {n.href === '/patient/messages' && unread > 0 && (
                <span className="ms-auto rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">{unread}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <button onClick={logout} className="mx-3 mb-4 rounded-lg border border-slate-700 px-3 py-2 text-xs hover:border-slate-500 hover:text-slate-200">
        تسجيل الخروج
      </button>
    </aside>
  );
}

/** Same links as the sidebar, as a strip on a phone: the portal is used in the
 * waiting room, so every screen has to work at 390 without a sidebar eating it. */
export function PortalMobileNav() {
  const pathname = usePathname();
  return (
    <div className="sticky top-0 z-20 flex gap-0.5 overflow-x-auto bg-slate-900 px-1.5 py-2 text-slate-400 md:hidden">
      {/* seven destinations do not fit as seven labels at 390, and a strip that
          cuts the last one in half reads as broken: the active item shows its
          name, the rest show their mark, and every one keeps an accessible name */}
      {NAV.map(n => {
        const active = pathname === n.href;
        return (
          <Link key={n.href} href={n.href} aria-label={n.label}
            className={`flex shrink-0 items-center gap-1 rounded-lg px-2 py-2 text-[11px] transition ${active ? 'bg-emerald-600 px-2.5 font-semibold text-white' : 'hover:bg-white/5'}`}>
            <span aria-hidden>{n.icon}</span>{active && <span>{n.label}</span>}
          </Link>
        );
      })}
    </div>
  );
}
