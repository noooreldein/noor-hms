'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * The section reveal: one definition, used by every screen.
 *
 * Fade 240ms, rise 20px over 350ms, cubic-bezier(.16, 1, .3, 1), 40ms stagger in
 * DOM order capped to a 400ms window, fired when the section enters the viewport
 * rather than at first paint — so a section below the fold is not already
 * finished by the time someone scrolls to it.
 *
 * Reduced motion drops to opacity only: the movement goes, the arrival stays.
 * The numbers live in globals.css (--dur-reveal, --reveal-rise, --reveal-ease,
 * --reveal-stagger) so this file and the stylesheet cannot drift apart.
 */
export function Reveal({ children, index = 0, count = 0, className = '' }: {
  children: React.ReactNode;
  /** Position in DOM order. */
  index?: number;
  /** How many items are staggering. The step is min(40ms, 400/count) so forty rows sweep
   *  in at 10ms each instead of ten of them sharing one 400ms window. */
  count?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setShown(true); return; }
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) { setShown(true); io.disconnect(); }
      }
    }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`reveal ${shown ? 'reveal-in' : ''} ${className}`}
      style={{ ['--reveal-i' as string]: index, ['--reveal-count' as string]: Math.max(count, 1) }}
    >
      {children}
    </div>
  );
}
