'use client';
/**
 * A scannable Code 128 symbol for an accession number.
 *
 * The accession is what the lab matches a specimen on, so it is printed as a symbol and not as
 * characters: a number a person reads and types at a patient's door is how tubes get mismatched.
 * The symbol carries the accession alone — the tube type sits beside it as text, because a scanner
 * reads the whole run and a label of «L261217CF65E5 · SERUM» is a string the lab never matches on.
 */
import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

export function Barcode({ value, height = 34, width = 1.4 }: { value: string; height?: number; width?: number }) {
  const ref = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!ref.current || !value) return;
    JsBarcode(ref.current, value, {
      format: 'CODE128',
      displayValue: false,
      height,
      width,
      margin: 0,
      background: '#ffffff',
      lineColor: '#000000',
    });
  }, [value, height, width]);

  return <svg ref={ref} role="img" aria-label={value} className="h-auto max-w-full" />;
}
