'use client';
import { useEffect, useRef, useState } from 'react';
import { fmtEGP } from '@/lib/money';
import { fmtInt } from '@/lib/format';
import { prefersReducedMotion } from '@/lib/motion';

/**
 * A KPI figure that counts up once, when it first appears.
 *
 * 940ms on expo.out: the figure is a number a person is about to read, so the motion has
 * to be finished before they start, and expo.out spends most of its length in the last
 * third, which is where the eye lands.
 *
 * Reduced motion is read in JavaScript, not only in CSS. The Suite shipped a counter that
 * was a JS tween and never saw the media query, so it kept moving under a setting that says
 * do not move — only a probe caught it. Here the query is read before the first frame and
 * the value is set rather than tweened.
 */
const DURATION = 940;
const EXPO_OUT = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

export type CountFormat = 'int' | 'money';

export const formatCount = (n: number, format: CountFormat) => (format === 'money' ? fmtEGP(n) : fmtInt(n));

export function CountUp({ value, format = 'int', className = '', stackUnit = false }: {
  value: number;
  format?: CountFormat;
  className?: string;
  /** the unit on its own line, for a card too narrow to hold an eight-figure amount and its
   *  currency side by side without clipping the text inside its own box */
  stackUnit?: boolean;
}) {
  // The first paint is already the start of the count, never the final figure: a card that
  // shows 9, drops to 0 and climbs again reads as a glitch, and the client render is where
  // the count begins (the server never renders a card that has data).
  const [shown, setShown] = useState<number>(() =>
    typeof window === 'undefined' || prefersReducedMotion() ? value : 0);
  const done = useRef(false);

  useEffect(() => {
    // a later value change is not a second count-up: the card is being re-read, not
    // discovered, and a figure that re-animates on every filter click is noise
    if (done.current) { setShown(value); return; }
    done.current = true;

    if (prefersReducedMotion() || !Number.isFinite(value) || value === 0) { setShown(value); return; }

    // start from zero in the same commit, so the card never paints its final figure and
    // then drops to count up from nothing
    setShown(0);
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      // clamp low as well as high: a frame timestamp can predate the moment the loop was
      // scheduled, and a negative t makes an ease-out return a negative figure (a card
      // briefly reading «-1» patients is worse than no animation at all)
      const t = Math.min(1, Math.max(0, (now - start) / DURATION));
      setShown(Math.round(value * EXPO_OUT(t)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  // The unit is a step down from the figure, the way money is set everywhere else: at the
  // figure's own size the م's baseline reads as a line through the amount, and «15,660.00 ج.م»
  // at 32px does not fit a 212px card — it ran 18px past the card's edge into the one beside it.
  if (format === 'money') {
    const [amount, unit] = fmtEGP(shown).split('\u00a0');
    const unitClass = 'text-[0.62em] font-bold text-soft';
    if (stackUnit) {
      return (
        <span className={`${className} flex flex-col items-start leading-tight`}>
          <span style={{ unicodeBidi: 'isolate' }}>{amount}</span>
          <span className={unitClass} style={{ unicodeBidi: 'isolate' }}>{unit}</span>
        </span>
      );
    }
    return (
      <span className={className}>
        <span style={{ unicodeBidi: 'isolate' }}>{amount}</span>{' '}
        <span className={unitClass} style={{ unicodeBidi: 'isolate' }}>{unit}</span>
      </span>
    );
  }
  return <span className={className}>{formatCount(shown, format)}</span>;
}
