#!/usr/bin/env node
/**
 * Fails the build when a component carries a colour of its own.
 *
 * The palette is one token block (src/app/globals.css) and one Tailwind mapping
 * (tailwind.config.ts). A hex literal or a `brand-*` class in a .tsx is how the
 * old hue came back last time: the token was right and sixteen files were not,
 * so the product's most-photographed screen showed a petrol token beside an
 * indigo pill and nobody could say what looked wrong.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'src';
/** A colour written in an inline style, unless it reads from a token. */
const inlineColour = /(?:color|background|backgroundColor|borderColor|fill|stroke|outlineColor)\s*:\s*['"`](#[0-9a-fA-F]{3,8}|rgba?\(\s*\d|hsla?\(\s*\d)/i;
const offenders = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) { walk(path); continue; }
    const isCss = path.endsWith('.css');
    if (!isCss && !/\.tsx?$/.test(path)) continue;
    if (path.endsWith('.test.ts') || path.endsWith('.test.tsx')) continue;
    let source = readFileSync(path, 'utf8');
    // a stylesheet may explain a token with its hex in a comment; the value
    // itself is an RGB triplet, so anything outside a comment is a literal
    if (isCss) source = source.replace(/\/\*[\s\S]*?\*\//g, '');
    const lines = source.split('\n');
    lines.forEach((line, i) => {
      // a marker on the line or the line above exempts it, so a wrapped JSX
      // attribute can still carry the reason it is exempt
      if (line.includes('tokens-ignore') || (lines[i - 1] ?? '').includes('tokens-ignore')) return;
      const hex = line.match(/#[0-9a-fA-F]{6}\b/) ?? line.match(/%23[0-9a-fA-F]{6}\b/);
      if (hex) offenders.push(`${path}:${i + 1}  hex ${hex[0]}`);
      const brand = line.match(/\bbrand-\d{2,3}\b/);
      if (brand) offenders.push(`${path}:${i + 1}  ${brand[0]} — use primary-*`);
      // a raw palette class is the same defect as a hex: it is a colour decision
      // made on a screen instead of in the token block
      const raw = line.match(/\b(?:bg|text|border|ring|from|via|to|fill|stroke|divide|placeholder|outline|decoration|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?\b/);
      if (raw) offenders.push(`${path}:${i + 1}  ${raw[0]} — use a token (ink, soft, line, canvas, surface, primary, ok, warn, bad)`);
      // an inline style is the third place a colour hides: it never touches a
      // class, so a class-based gate and a stylesheet scan both miss it
      const inline = line.match(inlineColour);
      if (inline) offenders.push(`${path}:${i + 1}  inline style colour — read a token with var()`);
    });
  }
};
walk(ROOT);

if (offenders.length) {
  console.error('Colour literals found in components — the palette lives in src/app/globals.css:\n');
  for (const o of offenders) console.error('  ' + o);
  console.error(`\n${offenders.length} offender(s).`);
  process.exit(1);
}
console.log('design tokens: no colour literals in components');
