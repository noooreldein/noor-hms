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

const SRC = resolve(process.cwd(), 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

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
