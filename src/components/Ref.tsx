import React from 'react';

/**
 * A reference number, as one isolated left-to-right run.
 *
 * An invoice number, a file number, a report number, an order number, a barcode, an accession number:
 * a string someone reads down a telephone and types into another system. In an Arabic sentence such a
 * value has two ways to go wrong, and both have happened here: it wraps (an invoice number broke as
 * «INV-2026-» then «0005», and a reference missing a digit is a wrong patient), and the bidi algorithm
 * reorders its parts (a telephone number read «1199 240 050»). Isolating the whole value as one LTR run
 * fixes the second; nowrap fixes the first; tabular figures keep two numbers of the same length
 * aligned so a digit cannot hide.
 *
 * Every reference rendered in text goes through this, the same way every telephone number goes through
 * <Phone>.
 */
export function Ref({ value, className = '' }: { value: string | number | null | undefined; className?: string }) {
  if (value == null || value === '') return <span className={className}>—</span>;
  return (
    <span
      dir="ltr"
      style={{ unicodeBidi: 'isolate', fontVariantNumeric: 'tabular-nums' }}
      className={`whitespace-nowrap ${className}`.trim()}
    >
      {value}
    </span>
  );
}
