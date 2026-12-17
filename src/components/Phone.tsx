import React from 'react';

/**
 * A telephone number, as one isolated left-to-right run.
 *
 * «050 240 1199» inside an Arabic sentence is three number groups with spaces between them, and in an
 * RTL paragraph the bidi algorithm lays the groups out in the wrong order: the patient reads
 * «1199 240 050» and dials nothing. The digits themselves are fine — it is the order of the groups
 * that reverses. Isolating the whole number as one LTR run fixes it wherever the number appears, so
 * every number goes through this component rather than a hand-written dir attribute.
 *
 * A device name or a barcode is the same problem; this is for numbers a person reads out or dials.
 */
export function Phone({ value, className = '' }: { value: string | null | undefined; className?: string }) {
  if (!value) return null;
  return (
    <span dir="ltr" style={{ unicodeBidi: 'isolate' }} className={`whitespace-nowrap ${className}`.trim()}>
      {value}
    </span>
  );
}
