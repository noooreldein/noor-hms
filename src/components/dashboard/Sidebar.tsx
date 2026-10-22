'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';

const NAV = [
  { href: '/dashboard', label: 'نظرة عامة', icon: '◧' },
  { href: '/dashboard/patients', label: 'المرضى', icon: '☺' },
  { href: '/dashboard/appointments', label: 'المواعيد', icon: '◷' },
  { href: '/dashboard/doctors', label: 'الأطباء', icon: '✚' },
  { href: '/dashboard/prescriptions', label: 'الروشتات', icon: '℞' },
  { href: '/dashboard/pharmacy', label: 'الصيدلية', icon: '❋' },
  { href: '/dashboard/billing', label: 'الفواتير', icon: '▤' },
  { href: '/dashboard/messages', label: 'رسائل المرضى', icon: '✉' },
  { href: '/dashboard/reports', label: 'التقارير', icon: '◧◧' },
  { href: '/dashboard/settings', label: 'الإعدادات', icon: '⚙' },
];

export function Sidebar({ clinicName }: { clinicName: string }) {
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
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-slate-900 text-slate-400">
      <div className="flex items-center gap-2.5 px-4 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 font-extrabold text-white">N</div>
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-white">{clinicName}</div>
          <div className="text-[10px]">Noor HMS</div>
        </div>
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3">
        {NAV.map(n => {
          const active = pathname === n.href;
          return (
            <Link key={n.href} href={n.href}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] transition ${active ? 'bg-brand-600 font-semibold text-white' : 'hover:bg-white/5 hover:text-slate-200'}`}>
              <span className="w-4 text-center">{n.icon}</span>{n.label}
              {n.href === '/dashboard/messages' && unread > 0 && (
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
