'use client';
import type { ReactNode } from 'react';
import { fmtDate, fmtDateTime } from '@/lib/format';

/**
 * One unit: a run of characters that must never break across lines and must not
 * be reordered by the bidi algorithm against the right-to-left page.
 *
 * Isolation, not direction. `unicode-bidi: isolate` takes the run out of the
 * surrounding paragraph and lets it find its own base direction, so a number
 * with a symbol after it («14:34 ✓», «120.00 ج.م», «40%») keeps the symbol on
 * the side the author put it, while a date carrying Arabic («9:00 ص»,
 * «النهاردة 14/12») still reads right-to-left. Forcing `dir="ltr"` would fix the
 * first and break the second.
 *
 * Every number-plus-symbol pair and every date goes through here. fmtDateTime
 * keeps its own isolate for text that leaves the building.
 */
export function Unit({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`whitespace-nowrap ${className}`} style={{ unicodeBidi: 'isolate' }}>
      {children}
    </span>
  );
}

/** A date, or a date and time, as one unit. The first caller of Unit. */
export function DateText({ value, time, timeZone }: {
  value: Date | string | null | undefined;
  time?: boolean;
  timeZone?: string;
}) {
  return <Unit>{time ? fmtDateTime(value, timeZone) : fmtDate(value, timeZone)}</Unit>;
}
