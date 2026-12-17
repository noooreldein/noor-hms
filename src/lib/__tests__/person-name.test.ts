/**
 * A person's name does not break inside itself.
 *
 * The defect: «أحمد سمير عبد الحميد» broke between «عبد» and «الحميد» in a transfer row at 390, which
 * reads as two people. «عبد الله» is one name, and a system that splits it tells the desk something
 * false. The component keeps the name on one line, truncates when the column is narrow, and carries the
 * whole name in `title` so nothing is lost.
 *
 * A test name is not a person: «الهيموجلوبين السكري» may wrap at its space and this test does not
 * constrain it.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PersonName } from '@/components/PersonName';

const LONG = 'أحمد سمير عبد الحميد';

describe('a person name is one unit', () => {
  it('renders the whole name as one run, never split between its words', () => {
    const html = renderToStaticMarkup(React.createElement(PersonName, { name: LONG }));
    expect(html).toContain(`>${LONG}<`);
    // no element boundary or line-break opportunity inside the name
    expect(html).not.toMatch(/<wbr|&#8203;|\n/);
    expect(html).not.toContain('عبد<');
  });

  it('keeps the whole name readable when the column truncates it', () => {
    const html = renderToStaticMarkup(React.createElement(PersonName, { name: LONG }));
    expect(html).toContain(`title="${LONG}"`);
    expect(html).toContain('truncate');
    expect(html).toContain('max-w-full');
  });

  it('marks the run as its own direction, so an Arabic name in a mixed row is not reordered', () => {
    const html = renderToStaticMarkup(React.createElement(PersonName, { name: LONG }));
    expect(html).toContain('dir="auto"');
  });

  it('renders a dash for a missing name instead of the word null', () => {
    const html = renderToStaticMarkup(React.createElement(PersonName, { name: null }));
    expect(html).toBe('<span class="">—</span>');
  });
});
