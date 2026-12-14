'use client';
import { usePathname } from 'next/navigation';
import { BUILD_SHA, DEMO_NOTICE, PUBLIC_DEMO } from '@/lib/demo';

/**
 * The line a visitor reads: this is a demo, the data is invented, and it lives on their device.
 *
 * The build sha used to sit in the same chip, which put a commit id on a screen a clinic shows
 * a patient. It answers a developer's question, so it now goes where a developer looks: the
 * browser console, once, and dist/demo-build.json. It renders nothing outside a demo build.
 */
export function DemoChip() {
  if (!PUBLIC_DEMO) return null;
  // Not inside the clinic: the floating chip sat over the last row of the pharmacy table —
  // a notice that hides a medicine is an obstruction — and the sidebar card already carries
  // the same sentence where a person looks for «what am I running». The portal and the public
  // pages have no sidebar card, so there the chip stays.
  const pathname = usePathname();
  if (pathname?.startsWith('/dashboard')) return null;
  if (typeof window !== 'undefined') {
    const w = window as unknown as { __hmsDemoShaLogged?: boolean };
    if (!w.__hmsDemoShaLogged) {
      w.__hmsDemoShaLogged = true;
      // eslint-disable-next-line no-console
      console.info(`HMS demo build ${BUILD_SHA} — version also in /demo-build.json`);
    }
  }
  return (
    <div className="fixed bottom-3 start-1/2 z-[60] -translate-x-1/2 rounded-full border border-warn bg-warn-fill px-3 py-1 text-[11px] font-semibold text-warn-ink shadow-sm">
      {DEMO_NOTICE}
    </div>
  );
}
