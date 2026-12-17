/**
 * Money is formatted in one place.
 *
 * The canonical decision — one amount form, «ج.م 120.00», produced only by money.ts — was written down
 * in docs/LAB.md, and the lab's billing screen broke it anyway: it built its own string with
 * `(minor / 100).toFixed(0)` and rounded every balance to whole pounds while the receipt printed the
 * piastres. A rule that lives only in a document is a rule the next person has not read, so this test
 * is the rule: a currency literal may appear only in a file that gets its digits from money.ts, and no
 * file may round minor units into pounds itself.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(process.cwd(), 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith('.ts') || name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

/** Every edition's source of truth, so one run covers every edition. */
function editionOriginals(): Map<string, string> {
  const map = new Map<string, string>();
  const root = join(SRC, 'editions');
  for (const edition of readdirSync(root)) {
    const inner = join(root, edition, 'src');
    try {
      if (!statSync(inner).isDirectory()) continue;
    } catch { continue; }
    for (const f of walk(inner)) map.set(f.replace(inner, ''), f);
  }
  return map;
}

function sources(): { rel: string; text: string }[] {
  const originals = editionOriginals();
  return [...walk(SRC), ...originals.values()]
    .filter(f => !f.includes('__tests__'))
    .filter(f => f.startsWith(join(SRC, 'editions')) || !originals.has(f.replace(SRC, '')))
    .map(f => ({ rel: f.replace(SRC, 'src'), text: readFileSync(f, 'utf8') }));
}

describe('one money formatter', () => {
  it('no currency literal outside a file that formats through money.ts', () => {
    const offenders = sources()
      .filter(({ rel }) => rel !== 'src/lib/money.ts')
      .filter(({ text }) => !/from '@\/lib\/money'|from '\.\/money'|from '\.\.\/money'/.test(text))
      // a currency literal in a comment explains the rule; in code it builds a second formatter
      .filter(({ text }) => text.split('\n').some(line => {
        const trimmed = line.trim();
        if (trimmed.startsWith('*') || trimmed.startsWith('//') || trimmed.startsWith('/*')) return false;
        return trimmed.includes('ج.م');
      }))
      .map(({ rel }) => rel);
    expect(offenders, 'these files build a currency string without money.ts').toEqual([]);
  });

  it('no file rounds minor units into pounds itself', () => {
    const offenders: string[] = [];
    for (const { rel, text } of sources()) {
      if (rel === 'src/lib/money.ts') continue;
      text.split('\n').forEach((line, i) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('*') || trimmed.startsWith('//')) return;
        // the rounding bug itself: a money variable (…Minor) turned into pounds and rounded to whole
        // pounds. Converting to pounds for an input value with two decimals is not the same thing, and
        // neither is basis points becoming a percentage.
        if (/Minor\s*\/\s*100\)\s*\.toFixed\(0\)/.test(line)) offenders.push(`${rel}:${i + 1}`);
      });
    }
    expect(offenders, 'money is rendered by money.ts, never by dividing minor units here').toEqual([]);
  });
});
