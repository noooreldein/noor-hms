#!/usr/bin/env node
/**
 * Horizontal overflow, measured in the geometry rather than in the scrollbars.
 *
 * `scrollWidth - clientWidth` is the obvious check and it is wrong in a right-to-left
 * document: the inline-start edge is not scrollable, so content that runs past the right edge
 * reports zero. A row that overflowed its panel by 64px at 1440 and 166px at 1280 passed that
 * comparison the whole time.
 *
 * So this compares rectangles. For every flex or grid container on the screen, the children's
 * own bounding boxes are compared with the parent's content box on BOTH edges: a child that
 * starts before the content box's left edge or ends after its right edge is overflow, whatever
 * the scrollbar says. Containers that scroll on purpose (`overflow-x: auto|scroll`) are skipped
 * — their overflow is the feature — and reported separately as intentional.
 *
 * The second symptom is the same defect from the other side: columns squeezed until they are
 * unreadable. A child narrower than MIN_CHILD px inside a row that has room for more is
 * reported too, because a table that fits by collapsing every column to 30px is not fitting.
 *
 * Three widths, because a layout that holds at 1440 can be broken at 1280 by the same padding.
 *
 *   BASE_URL=http://127.0.0.1:3000 node scripts/check-overflow.mjs
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';

/**
 * Where the browser is. CI's runner and this machine keep it in different places, and a gate
 * that fails because it looked in one directory is a gate that gets deleted. CHROME overrides.
 */
const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync)
  || 'google-chrome';

import { discoverRoutes } from './lib/discover-routes.mjs';

const B = process.env.BASE_URL || 'http://127.0.0.1:3000';
const EMAIL = process.env.STAFF_EMAIL || 'hoda@nileclinic.eg';
const PASSWORD = process.env.STAFF_PASSWORD || 'clinic-demo-2026';
const WIDTHS = (process.env.WIDTHS || '1440,1366,1280').split(',').map(Number);
const MIN_CHILD = 24;
const s = ms => new Promise(r => setTimeout(r, ms));

const { routes: ROUTES, dynamic: DYNAMIC } = discoverRoutes();

const b = await puppeteer.launch({
  executablePath: BROWSER,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const p = await b.newPage();
await p.setViewport({ width: WIDTHS[0], height: 1000 });
await p.goto(B + '/login', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=email]');
await p.type('input[type=email]', EMAIL);
await p.type('input[type=password]', PASSWORD);
await p.click('button.btn-primary');
await p.waitForFunction(() => location.pathname.startsWith('/dashboard'));
await s(600);

const measure = () => p.evaluate(MIN => {
  const problems = [];
  const skipped = [];
  const nodes = document.querySelectorAll('div, section, form, ul, li, table, tbody, tr, header, footer, main, aside, article');
  for (const el of nodes) {
    const cs = getComputedStyle(el);
    if (cs.display !== 'flex' && cs.display !== 'grid' && cs.display !== 'inline-flex') continue;
    if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') { skipped.push(el.className.toString().slice(0, 40)); continue; }
    const kids = [...el.children].filter(k => {
      const kcs = getComputedStyle(k);
      if (kcs.position === 'fixed' || kcs.position === 'absolute') return false;
      const r = k.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (kids.length < 2) continue;
    const box = el.getBoundingClientRect();
    const pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
    const bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    const left = box.left + bl + pl, right = box.right - br - pr;
    const rects = kids.map(k => k.getBoundingClientRect());
    const minLeft = Math.min(...rects.map(r => r.left));
    const maxRight = Math.max(...rects.map(r => r.right));
    const overLeft = Math.round(left - minLeft);
    const overRight = Math.round(maxRight - right);
    const minChild = Math.round(Math.min(...rects.map(r => r.width)));
    const label = `${el.tagName.toLowerCase()}.${(el.className.toString() || '').split(' ').filter(Boolean).slice(0, 3).join('.')}`;
    if (overLeft > 1 || overRight > 1) problems.push({ label, overLeft, overRight, kids: kids.length });
    else if (minChild < MIN && box.width > 200) {
      // only a squeezed child that carries words is a defect: an 18px icon and an empty spacer
      // are the size they are on purpose, and a rule that cannot tell them apart gets switched off
      const thin = kids.find(k => k.getBoundingClientRect().width < MIN);
      // a one-character child is a divider («|» between two facts), not a column that lost a
      // fight with its neighbours; a column needs at least two characters to be a column
      const words = (thin?.textContent || '').trim();
      const isDivider = words.length < 2;
      if (words && !isDivider) problems.push({ label, squeezed: minChild, kids: kids.length, words: words.slice(0, 24) });
    }
  }
  return { problems, skipped: skipped.length };
}, MIN_CHILD);

const rows = [];
const failures = [];
for (const width of WIDTHS) {
  await p.setViewport({ width, height: 1000 });
  for (const route of ROUTES) {
    await p.goto(B + route, { waitUntil: 'networkidle2' });
    await s(350);
    const { problems, skipped } = await measure();
    const worst = problems.reduce((m, x) => Math.max(m, x.overLeft || 0, x.overRight || 0, x.squeezed ? 1 : 0), 0);
    rows.push({ width, route, problems: problems.length, worst, skipped });
    if (problems.length) failures.push({ width, route, problems });
  }
}

// one line per width and screen: the number the report quotes
for (const width of WIDTHS) {
  const forWidth = rows.filter(r => r.width === width);
  const bad = forWidth.filter(r => r.problems > 0);
  console.log(`\n${width}px — ${forWidth.length - bad.length}/${forWidth.length} screens clean`);
  for (const r of forWidth) {
    console.log(`  ${r.route}: ${r.problems ? `${r.problems} overflow` : 'ok'}${r.skipped ? ` (${r.skipped} scrolling container${r.skipped > 1 ? 's' : ''} skipped)` : ''}`);
  }
}
if (DYNAMIC.length) console.log(`\nnot covered (dynamic route): ${DYNAMIC.join(', ')}`);
await b.close();
if (failures.length) {
  console.error('\noverflow: FAILED — content outside its container, or a column squeezed below 24px');
  for (const f of failures) for (const x of f.problems) console.error(`  ${f.width}px ${f.route}: ${x.label} ${x.overLeft > 1 ? `overflows the start edge by ${x.overLeft}px ` : ''}${x.overRight > 1 ? `overflows the end edge by ${x.overRight}px ` : ''}${x.squeezed ? `child squeezed to ${x.squeezed}px («${x.words}»)` : ''}`);
  process.exit(1);
}
console.log('\noverflow: nothing outside its container at any measured width');
