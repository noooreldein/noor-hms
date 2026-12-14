'use client';
import { BUILD_SHA, DEMO_NOTICE, PUBLIC_DEMO } from '@/lib/demo';

/**
 * The line a visitor reads: this is a demo, the data is invented, and it lives on their device.
 *
 * The build sha sits in the same chip, so "which version is this demo" is answerable from the
 * screen rather than from whoever deployed it. It renders nothing outside a demo build.
 */
export function DemoChip() {
  if (!PUBLIC_DEMO) return null;
  return (
    <div className="fixed bottom-3 start-1/2 z-[60] -translate-x-1/2 rounded-full border border-warn bg-warn-fill px-3 py-1 text-[11px] font-semibold text-warn-ink shadow-sm">
      {DEMO_NOTICE}
      <span className="mx-1.5 text-line">·</span>
      <span className="font-mono" dir="ltr">{BUILD_SHA}</span>
    </div>
  );
}
