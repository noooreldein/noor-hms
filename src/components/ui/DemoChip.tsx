'use client';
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
