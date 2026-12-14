#!/usr/bin/env node
/**
 * A dash, a slash or a hash between a numeral and Arabic text reads as a minus, a fraction
 * or part of the number. Every time this shipped it was read wrong — by the user, by the
 * reviewer, and by us in a capture.
 *
 * The rule this gate enforces: separate them. «12/11/2026» is fine (digits on both sides),
 * «3- تم» is not. Use · or a space or parentheses instead.
 *
 * What it looks at: string literals and JSX text in .tsx/.ts sources, for a digit directly
 * followed by - / # and then Arabic, or Arabic directly followed by one of those and a digit.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['src'];
const AR = '\\u0600-\\u06FF';
const PATTERNS = [
  { re: new RegExp(`[0-9][-/\\u2013\\u2014#][${AR}]`, 'u'), what: 'digit, separator, Arabic' },
  { re: new RegExp(`[${AR}][-/\\u2013\\u2014#][0-9]`, 'u'), what: 'Arabic, separator, digit' },
];

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.(tsx|ts)$/.test(name)) out.push(path);
  }
  return out;
}

const problems = [];
for (const root of ROOTS) {
  for (const file of walk(root)) {
    if (/\.test\./.test(file)) continue;
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      // dates like 12/11/2026 and ranges like 9-13 are digits on both sides: allowed
      for (const { re, what } of PATTERNS) {
        if (re.test(line)) problems.push(`${file}:${i + 1}: ${what} — ${line.trim().slice(0, 90)}`);
      }
    });
  }
}

if (problems.length) {
  console.error('bidi separators: FAILED — separate a numeral from Arabic with · or a space');
  for (const p of problems.slice(0, 40)) console.error('  ' + p);
  process.exit(1);
}
console.log('bidi separators: no dash, slash or hash between a numeral and Arabic text');
