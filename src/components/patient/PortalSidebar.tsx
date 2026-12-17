'use client';
import { IS_CLINIC, IS_LAB, PRODUCT_NAME } from '@/lib/edition';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Ico, type IconName } from '@/components/ui/Icon';

// Glyphs like ◧ ⌕ ❤ ▤ render differently on every device and in their own
// colours; the portal uses the same stroked icon set as the desk.
// The clinic edition's patient portal has doctors, appointments, a prescription
// list and a clinical file. A laboratory has none of those: a lab patient has
// orders, reports, invoices and messages. A destination the edition does not
// have is not shown greyed out — it is not there, and the page behind it answers
// 404 (see the edition guard in each clinic-only page).
const CLINIC_ONLY: { href: string; label: string; icon: IconName }[] = [
  { href: '/patient/doctors', label: 'احجز دكتور', icon: 'search' },
  { href: '/patient/appointments', label: 'مواعيدي', icon: 'clock' },
  { href: '/patient/prescriptions', label: 'روشتاتي', icon: 'rx' as IconName },
  { href: '/patient/file', label: 'ملفي الطبي', icon: 'heart' },
];

// «فواتيري» was out of the lab list while the only invoice screen read the
// clinic's `Invoice` table: for a lab patient it opened on «لا توجد بيانات بعد»
// while the bill sat at the desk. It is back now that the lab has its own read,
// and it points at /patient/lab/invoices — not at the clinic screen, which stays
// hidden in this edition.
const NAV: { href: string; label: string; icon: IconName }[] = IS_LAB
  ? [
      { href: '/patient/lab', label: 'تحاليل المعمل', icon: 'lab' as IconName },
      // billing came back when it read the lab's own invoices: before that, this
      // destination opened on «لا توجد بيانات بعد» while the bill sat at the desk
      { href: '/patient/lab/invoices', label: 'فواتيري', icon: 'receipt' as IconName },
      // the front desk, not a clinician: it answers about your own record and refuses anything clinical
      // a speech bubble, not an envelope: this is a conversation with the front desk, and an envelope
      // would tell a patient they are writing to the lab before they read a word
      { href: '/patient/assistant', label: 'استقبال المعمل', icon: 'chat' },
    ]
  : [
      { href: '/patient', label: 'الرئيسية', icon: 'home' },
      ...CLINIC_ONLY,
      { href: '/patient/invoices', label: 'فواتيري', icon: 'receipt' },
      { href: '/patient/messages', label: 'رسائلي', icon: 'mail' },
    ];

/**
 * Which destination is current.
 *
 * A destination owns its own page and anything under it, so a report at
 * /patient/lab/5 is still «تحاليل المعمل». But only one can be current: /patient/lab/invoices
 * also matches the prefix /patient/lab, and marking both put two filled pills on the strip and
 * left a patient unable to tell where they were. The longest matching href wins, and the home
 * matches only itself.
 */
function currentHref(pathname: string, nav: { href: string }[]): string | null {
  let best: string | null = null;
  for (const { href } of nav) {
    const matches = href === '/patient' ? pathname === '/patient' : pathname === href || pathname.startsWith(`${href}/`);
    if (matches && (best === null || href.length > best.length)) best = href;
  }
  return best;
}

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
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-inverse text-soft md:flex">
      <div className="flex items-center gap-2.5 px-4 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary font-extrabold text-primary-ink">M</div>
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-primary-ink">{name}</div>
          <div className="text-[10px]">بوابة المريض — {PRODUCT_NAME}</div>
        </div>
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3">
        {NAV.map(n => {
          const active = currentHref(pathname, NAV) === n.href;
          return (
            <Link key={n.href} href={n.href}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] transition ${active ? 'bg-primary font-semibold text-primary-ink' : 'hover:bg-surface/5 hover:text-inverse-muted'}`}>
              <Ico name={n.icon} />{n.label}
              {n.href === '/patient/messages' && unread > 0 && (
                <span className="ms-auto rounded-full bg-bad px-1.5 text-[10px] font-bold text-primary-ink">{unread}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <button onClick={logout} className="mx-3 mb-4 rounded-lg border border-line px-3 py-2 text-xs hover:border-line hover:text-inverse-muted">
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
    <div className="sticky top-0 z-20 flex gap-0.5 overflow-x-auto bg-inverse px-1.5 py-2 text-soft md:hidden">
      {/* Every destination is labelled when the strip holds few enough to fit;
          with more, the current one carries its name and the rest their mark,
          because a strip that cuts a label in half reads as broken. The mark is
          the drawn glyph, never the icon's dictionary key — an earlier build
          printed «mail receipt heart lab» as text because it rendered the key. */}
      {NAV.map(n => {
        const active = currentHref(pathname, NAV) === n.href;
        const showLabel = NAV.length <= 5 || active;
        return (
          <Link key={n.href} href={n.href} aria-label={n.label} aria-current={active ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-1 rounded-lg px-2 py-2 text-[11px] transition ${active ? 'bg-primary px-2.5 font-semibold text-primary-ink' : 'hover:bg-surface/5'}`}>
            <Ico name={n.icon} aria-hidden />
            {showLabel && <span className="whitespace-nowrap">{n.label}</span>}
          </Link>
        );
      })}
    </div>
  );
}
