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
const offenders = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) { walk(path); continue; }
    if (!/\.tsx?$/.test(path)) continue;
    if (path.endsWith('.test.ts') || path.endsWith('.test.tsx')) continue;
    const lines = readFileSync(path, 'utf8').split('\n');
    lines.forEach((line, i) => {
      // a marker on the line or the line above exempts it, so a wrapped JSX
      // attribute can still carry the reason it is exempt
      if (line.includes('tokens-ignore') || (lines[i - 1] ?? '').includes('tokens-ignore')) return;
      const hex = line.match(/#[0-9a-fA-F]{6}\b/) ?? line.match(/%23[0-9a-fA-F]{6}\b/);
      if (hex) offenders.push(`${path}:${i + 1}  hex ${hex[0]}`);
      const brand = line.match(/\bbrand-\d{2,3}\b/);
      if (brand) offenders.push(`${path}:${i + 1}  ${brand[0]} — use primary-*`);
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
