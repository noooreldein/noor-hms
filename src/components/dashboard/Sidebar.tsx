'use client';
import Link from 'next/link';
import { DEMO_NOTICE, PUBLIC_DEMO } from '@/lib/demo';
import { IS_CLINIC, IS_LAB, PRODUCT_NAME } from '@/lib/edition';
import { Ico } from '@/components/ui/Icon';

const ICONS: Record<string, string> = {
  overview: 'M3 13h8V3H3v10zm10 8h8V11h-8v10zM3 21h8v-6H3v6zm10-12h8V3h-8v6z',
  patients: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  calendar: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  doctor: 'M6 3v6a4 4 0 0 0 8 0V3M4 3h4M12 3h4M18 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 10v5a4 4 0 0 1-8 0M18 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  ...(IS_CLINIC ? { rx: 'M18 2h-3a5 5 0 0 0-5 5c0 2 1 3 1 3l-6 6a2 2 0 1 0 3 3l6-6s1 1 3 1a5 5 0 0 0 0-10h-2M11 7l2 2m5-5-2 2' } : {}),
  // the shelf glyph only exists in the clinic edition
  ...(IS_CLINIC
    ? { pharmacy: 'M12 2v20M2 12h20M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z' }
    : {}),
  // a test tube: the lab edition's first-class object, not the clinic's shelf
  ...(IS_LAB ? { lab: 'M9 2v6.5L4.6 17A3 3 0 0 0 7.2 21h9.6a3 3 0 0 0 2.6-4L15 8.5V2M9 2h6M7.5 14h9' } : {}),
  invoice: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zM14 2v6h6M8 13h8m-8 4h5',
  check: 'M20 6 9 17l-5-5',
  alert: 'M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10z',
  reports: 'M3 3v18h18M7 15l3-4 3 3 5-7',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.06-.4.1-.8.1-1.2z',
};
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '@/lib/motion';
import { api } from '@/lib/client';

const NAV = [
  { href: '/dashboard', label: 'نظرة عامة', icon: 'overview' },
  { href: '/dashboard/patients', label: 'المرضى', icon: 'patients' },
  // a laboratory has no appointment book: the patient portal already answers 404 for one
  ...(IS_CLINIC ? [{ href: '/dashboard/appointments', label: 'المواعيد', icon: 'calendar' }] : []),
  // in a lab these are the referring doctors: the ones who send orders and read released reports
  { href: '/dashboard/doctors', label: IS_LAB ? 'الأطباء المحوّلون' : 'الأطباء', icon: 'doctor' },
  ...(IS_CLINIC ? [{ href: '/dashboard/prescriptions', label: 'الروشتات', icon: 'rx' }] : []),
  // the pharmacy is the clinic edition's; the lab edition has no shelf
  ...(IS_CLINIC ? [{ href: '/dashboard/pharmacy', label: 'الصيدلية', icon: 'pharmacy' }] : []),
  // the lab edition works from a bench, so its first entry is the bench
  ...(IS_LAB ? [{ href: '/dashboard/lab/worklist', label: 'شغل المعمل', icon: 'lab' }] : []),
  ...(IS_LAB ? [{ href: '/dashboard/lab/authorise', label: 'اعتماد النتائج', icon: 'check' }] : []),
  // the lab's own notices screen, and the only chat destination in this edition: the
  // clinic's patient chat is not a lab's, and two rows whose labels differ by one letter
  // read as a duplicate
  ...(IS_LAB ? [{ href: '/dashboard/lab/notices', label: 'إشعارات المرضى', icon: 'chat' }] : []),
  ...(IS_LAB ? [{ href: '/dashboard/lab/orders/new', label: 'طلب تحاليل', icon: 'invoice' }] : []),
  ...(IS_LAB ? [{ href: '/dashboard/lab/collection', label: 'السحب من المنزل', icon: 'calendar' }] : []),
  ...(IS_LAB ? [{ href: '/dashboard/lab/transfers', label: 'التحويل للمعمل المركزي', icon: 'lab' }] : []),
  ...(IS_LAB ? [{ href: '/dashboard/lab/supplies', label: 'مخزون المعمل', icon: 'lab' }] : []),
  ...(IS_LAB ? [{ href: '/dashboard/lab/catalogue', label: 'كتالوج التحاليل', icon: 'reports' }] : []),
  // the lab bills its own orders: a lab invoice is not a clinic invoice with a different word on it
  ...(IS_LAB
    ? [{ href: '/dashboard/lab/billing', label: 'الفواتير', icon: 'invoice' }]
    : [{ href: '/dashboard/billing', label: 'الفواتير', icon: 'invoice' }]),
  ...(IS_CLINIC ? [{ href: '/dashboard/messages', label: 'رسائل المرضى', icon: 'chat' }] : []),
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
  // One pill travels between destinations instead of every row lighting up on its own:
  // the eye follows the shape, and the arrival is the only thing that moves. The leading
  // edge of the move (0.36s) outruns the trailing edge (0.55s), so the pill stretches
  // toward its destination and settles into it.
  const navRef = useRef<HTMLElement | null>(null);
  const [pill, setPill] = useState<{ x: number; y: number; w: number; h: number; r: string } | null>(null);
  const [pillReady, setPillReady] = useState(false);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const place = () => {
      const el = nav.querySelector<HTMLElement>('[data-active="true"]');
      if (!el) { setPill(null); return; }
      setPill({
        x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight,
        // the pill takes the row's own radius, so the two can never disagree
        r: getComputedStyle(el).borderRadius || '12px',
      });
    };
    place();
    // the strip on a phone and the column on a desk are the same nav in two layouts
    const ro = new ResizeObserver(place);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [pathname]);
  // the first placement is not a move: it must appear where it belongs, not fly in
  useEffect(() => {
    if (!pill || pillReady) return;
    const id = requestAnimationFrame(() => setPillReady(true));
    return () => cancelAnimationFrame(id);
  }, [pill, pillReady]);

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
          <div className="text-[10px]">{PRODUCT_NAME}</div>
          {/* The user card with the licence line is hidden below md, so on a phone the clinic
              showed no demo notice at all — and a phone is how most visitors will open this.
              The notice lives in the header here, where nothing covers a row. */}
          {PUBLIC_DEMO && (
            <div className="text-[10px] leading-tight text-inverse-muted md:hidden">{DEMO_NOTICE}</div>
          )}
        </div>
        <button onClick={logout} aria-label="تسجيل الخروج"
          className="ms-auto rounded-lg border border-line/10 px-2.5 py-1.5 text-xs text-inverse-muted md:hidden"><Ico name="power" className="h-4 w-4" /></button>
      </div>
      <nav ref={navRef} className="nav-strip relative flex w-full min-w-0 flex-1 gap-0.5 overflow-x-auto px-3 pb-2 md:flex-col md:overflow-y-auto md:pb-0 md:[mask-image:none]">
        <span aria-hidden className="pointer-events-none absolute z-0 bg-primary-600 shadow-lg shadow-primary-600/25"
          style={{
            top: pill?.y ?? 0,
            left: pill?.x ?? 0,
            width: pill?.w ?? 0,
            height: pill?.h ?? 0,
            opacity: pill ? 1 : 0,
            clipPath: `inset(0 round ${pill?.r ?? '12px'})`,
            transition: pillReady && !prefersReducedMotion()
              ? 'top 360ms cubic-bezier(0.33,1,0.68,1), left 360ms cubic-bezier(0.33,1,0.68,1), width 550ms cubic-bezier(0.65,0,0.35,1), height 550ms cubic-bezier(0.65,0,0.35,1)'
              : 'none',
          }} />
        {NAV.map(n => {
          const active = pathname === n.href;
          return (
            <Link key={n.href} href={n.href} data-active={active ? 'true' : undefined}
              className={`group relative z-10 flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-[13px] transition ${active ? 'font-semibold text-primary-ink' : 'text-soft hover:bg-surface/5 hover:text-inverse-muted'}`}>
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
            {/* wrapped, not truncated: «نسخة تجريبية — بيانات وهمية على جهازك» cut at the
                sidebar's width loses the half that says the data is local */}
            {licenceLabel && <div className="text-[10px] leading-tight text-inverse-muted">{licenceLabel}</div>}
          </div>
        </div>
        <button onClick={logout} className="mt-2.5 w-full rounded-lg bg-surface/5 px-3 py-1.5 text-[11px] text-inverse-muted transition hover:bg-bad/15 hover:text-bad-ink">
          <Ico name="power" className="h-4 w-4" /> تسجيل الخروج
        </button>
      </div>
    </aside>
  );
}
