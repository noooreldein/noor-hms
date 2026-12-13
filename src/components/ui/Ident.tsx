import React from 'react';

/**
 * A value with a fixed internal order: an invoice number, a receipt number, a
 * phone, a national id.
 *
 * Two things must never happen to one of these, and both happened before this
 * existed: a line break inside it («INV-2026-» then «0007»), and a reversal
 * inside a right-to-left line («050 234 7788» read back to front). Neither is
 * visible in a screenshot until someone dials the number or quotes the invoice,
 * so the rule lives in one class rather than in each screen's memory.
 *
 * Dates and times are values too, but they carry Arabic meridiems, so they take
 * `whitespace-nowrap` alone — the class here would force them left to right.
 */
export function Ident({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <span className={`ident ${className}`.trim()}>{children}</span>;
}
