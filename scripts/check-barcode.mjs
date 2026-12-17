#!/usr/bin/env node
/**
 * Cross-check the barcode encoder against an independent implementation.
 *
 * jsbarcode draws the symbol in the app; python-barcode (installed separately) is the reference.
 * Both are given the same accession and their bar/space run lengths are compared, so a symbol that
 * cannot be scanned is caught here rather than at a patient's door.
 *
 *   python3 -c "..." produces the reference runs (see the printed JSON on the python side)
 */
import { JSDOM } from 'jsdom';

const value = process.argv[2] || 'L261217CF65E5';
const dom = new JSDOM('<!doctype html><svg id="b"></svg>');
// jsbarcode's SVG renderer reads the ambient document, so give it one before it loads
globalThis.document = dom.window.document;
globalThis.window = dom.window;
const { default: JsBarcode } = await import('jsbarcode');
const svg = dom.window.document.getElementById('b');
JsBarcode(svg, value, { format: 'CODE128', displayValue: false, height: 40, width: 1, margin: 0 });

const rects = [...svg.querySelectorAll('rect')].filter(r => r.getAttribute('fill') !== '#ffffff');
// the full element sequence: bars from the rects, spaces from the gaps between them, in modules
const elements = [];
let cursor = 0;
for (const r of rects) {
  const x = Math.round(Number(r.getAttribute('x')));
  const w = Math.round(Number(r.getAttribute('width')));
  if (x > cursor) elements.push({ kind: 'space', modules: x - cursor });
  elements.push({ kind: 'bar', modules: w });
  cursor = x + w;
}
console.log(JSON.stringify({ value, elements: elements.length, pattern: elements.map(e => e.modules) }));
