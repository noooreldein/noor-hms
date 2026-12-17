import React from 'react';
import { fmtEGP } from '@/lib/money';
import { toArabicDigits } from '@/lib/format';

/**
 * An amount of money, formatted in one place and laid out so it cannot be misread.
 *
 * Two things go wrong with a number in Arabic text: the currency and the digits can be reordered by
 * the bidi algorithm, and a figure split across a line reads as two figures. An amount is isolated as
 * one LTR run, never wraps, and uses tabular figures so a column of amounts lines up and a missing
 * digit is visible.
 *
 * The formatting itself is `fmtEGP`, the same function the desk's screens use, and the lab's numeral
 * style decides the digits — so a patient's screen, the desk's screen and the printed receipt cannot
 * disagree about how much money is being talked about.
 */
export function Money({ minor, style = 'LATIN', className = '' }: {
  minor: number | null | undefined;
  style?: string;
  className?: string;
}) {
  const text = fmtEGP(minor);
  return (
    <span
      dir="ltr"
      style={{ unicodeBidi: 'isolate', fontVariantNumeric: 'tabular-nums' }}
      className={`whitespace-nowrap ${className}`.trim()}
    >
      {style === 'ARABIC_INDIC' ? toArabicDigits(text) : text}
    </span>
  );
}
