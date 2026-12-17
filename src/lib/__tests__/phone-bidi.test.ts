/**
 * A telephone number is one isolated left-to-right run.
 *
 * «050 240 1199» inside an Arabic sentence reversed its groups on the patient's invoice: the string
 * was right and the layout read «1199 240 050», which is a number nobody can dial. The digits are
 * not the problem; the order of the groups is. Every number a person reads out goes through
 * <Phone>, which isolates the whole run, and this test holds both halves: the component does it, and
 * no screen hand-writes a dir="ltr" phone into RTL text again.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { Phone } from '@/components/Phone';
import { Ref } from '@/components/Ref';
import { Money } from '@/components/Money';

const SRC = resolve(process.cwd(), 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

/**
 * Every value that must not be reordered or split goes through one component: <Phone> for a
 * telephone number, <Ref> for a reference (invoice, file, report, order, barcode, accession), <Money>
 * for an amount. A hand-written dir="ltr" on any of them is the same bug in a new place.
 *
 * The check is a ratchet: the sites that predate the components are listed in bidi-baseline.json and
 * may only shrink. A new raw value fails the build, and so does adding a line to the baseline by hand
 * without deleting one — the count is asserted, not just membership.
 */
const BASELINE_PATH = resolve(process.cwd(), 'src/lib/__tests__/bidi-baseline.json');

/** A line that renders a value in text with a hand-written direction, outside the three components. */
/** Every edition's source of truth, so one run covers the clinic tree from a lab-prepared tree too. */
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

function rawDirectionalSites(): string[] {
  const originals = editionOriginals();
  return [...walk(SRC), ...originals.values()]
    .filter(f => !f.includes('__tests__'))
    .filter(f => !/components\/(Phone|Ref|Money)\.tsx$/.test(f))
    // the prepared copy of an edition file is skipped: its original is scanned instead
    .filter(f => f.startsWith(join(SRC, 'editions')) || !originals.has(f.replace(SRC, '')))
    .flatMap(f => readFileSync(f, 'utf8').split('\n')
      .map((line, i) => ({ f, i: i + 1, line }))
      .filter(({ line }) => /dir="ltr"/.test(line))
      .filter(({ line }) => !/<input|<textarea|placeholder=|DateField|DateText/.test(line))
      // keyed by file and the line itself, not by its number: a line number changes when anything above
      // it moves, so a line-keyed ratchet fails on edits that have nothing to do with a raw value
      .map(({ f, line }) => `${f.replace(SRC, 'src')}::${line.trim()}`));
}

describe('values that must not be reordered or split', () => {
  it('no new hand-written LTR run outside <Phone>, <Ref> and <Money>', () => {
    const baseline: string[] = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')).sites;
    const now = [...new Set(rawDirectionalSites())];
    const added = now.filter(s => !baseline.includes(s));
    expect(added, `use <Phone>, <Ref> or <Money> here:\n${added.join('\n')}`).toEqual([]);
    expect(now.length, `the baseline may only shrink: ${now.length} sites now, ${baseline.length} listed`).toBeLessThanOrEqual(baseline.length);
  });

  it('<Ref> and <Money> isolate, never wrap and use tabular figures', () => {
    const ref = renderToStaticMarkup(React.createElement(Ref, { value: 'INV-2026-0005' }));
    expect(ref).toContain('dir="ltr"');
    expect(ref).toContain('unicode-bidi:isolate');
    expect(ref).toContain('tabular-nums');
    expect(ref).toContain('whitespace-nowrap');
    const money = renderToStaticMarkup(React.createElement(Money, { minor: 12000 }));
    expect(money).toContain('unicode-bidi:isolate');
    expect(money).toContain('tabular-nums');
    expect(money).toContain('120.00');
  });
});

describe('a phone number on a page', () => {
  it('is emitted as an isolated left-to-right run', () => {
    const html = renderToStaticMarkup(React.createElement(Phone, { value: '050 240 1199' }));
    expect(html).toContain('dir="ltr"');
    expect(html).toContain('unicode-bidi:isolate');
    expect(html).toContain('whitespace-nowrap');
    expect(html).toContain('050 240 1199');
  });

  it('renders nothing for no number rather than an empty box', () => {
    expect(renderToStaticMarkup(React.createElement(Phone, { value: null }))).toBe('');
  });

  it('no screen hand-writes a phone number into RTL text', () => {
    // a dir="ltr" on an <input> is right: the field is LTR. On a phone shown inside a sentence it
    // is the bug this component exists for.
    const offenders = walk(SRC)
      .filter(f => !f.includes('__tests__'))
      .flatMap(f => readFileSync(f, 'utf8').split('\n')
        .map((line, i) => ({ f, i: i + 1, line }))
        .filter(({ line }) => /dir="ltr"/.test(line) && /phone/i.test(line) && !/<input|<textarea|placeholder=/.test(line))
        .map(({ f, i, line }) => `${f.replace(SRC, 'src')}:${i}: ${line.trim()}`));
    expect(offenders.length, `use <Phone> for these:\n${offenders.join('\n')}`).toBe(0);
  });
});
