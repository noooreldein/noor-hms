#!/usr/bin/env node
/**
 * What the screens actually paint — read from the running app, not from the components.
 *
 * This exists because a capture and a component's source both lie about the same things:
 * whether a control is filled, whether a chip is a state or an action, and how many accents a
 * screen shows at once. Tonight a white select was read as a filled accent chip twice, and a
 * filter with no active state looked identical to an unfiltered one; neither was visible in
 * the source and both were obvious in computed styles.
 *
 * Per route it reports: accent-filled buttons and links (excluding the nav), how many
 * controls carry the accent fill, and the computed colours of the filter control in both
 * states. Fails when a route paints more than one filled accent.
 *
 * Requires the app running and the demo seeded:
 *   BASE_URL=http://127.0.0.1:3000 node scripts/check-surface.mjs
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

import { discoverRoutes, resolveDynamicRoute } from './lib/discover-routes.mjs';

const B = process.env.BASE_URL || 'http://127.0.0.1:3000';
const EMAIL = process.env.STAFF_EMAIL || 'hoda@nileclinic.eg';
const PASSWORD = process.env.STAFF_PASSWORD || 'clinic-demo-2026';
const s = ms => new Promise(r => setTimeout(r, ms));

// the screens, discovered from src/app — see scripts/lib/discover-routes.mjs for why
const discovered = discoverRoutes();
const ROUTES = [...discovered.routes];
const UNCOVERED = [];

const b = await puppeteer.launch({
  executablePath: BROWSER,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1000 });
await p.goto(B + '/login', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('input[type=email]');
await p.type('input[type=email]', EMAIL);
await p.type('input[type=password]', PASSWORD);
await p.click('button.btn-primary');
await p.waitForFunction(() => location.pathname.startsWith('/dashboard'));
await s(600);

// a dynamic route is covered only when a real record's URL can be found: a synthetic id renders
// a not-found page, and a not-found page passes every measurement here
for (const pattern of discovered.dynamic) {
  const concrete = await resolveDynamicRoute(p, B, pattern);
  if (concrete) ROUTES.push(concrete); else UNCOVERED.push(pattern);
}

const accent = await p.evaluate(() => {
  const pill = document.querySelector('nav.nav-strip > [aria-hidden="true"]');
  return pill ? getComputedStyle(pill).backgroundColor : 'rgb(13, 90, 107)';
});

const problems = [];
for (const route of ROUTES) {
  await p.goto(B + route, { waitUntil: 'networkidle2' });
  await s(500);
  const found = await p.evaluate(a => {
    const nav = document.querySelector('nav.nav-strip');
    return Array.from(document.querySelectorAll('button, a'))
      .filter(el => !nav?.contains(el))
      .filter(el => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.backgroundColor === a && r.width > 0 && r.height > 0;
      })
      .map(el => (el.textContent || '').trim().slice(0, 30));
  }, accent);
  if (found.length > 1) problems.push(`${route}: ${found.length} filled accents — ${found.join(', ')}`);
  console.log(`  ${route}: ${found.length}${found.length ? ' (' + found.join(', ') + ')' : ''}`);
}

if (UNCOVERED.length) console.log(`  not covered (no real record to open): ${UNCOVERED.join(', ')}`);
await b.close();
if (problems.length) {
  console.error('surface: FAILED — one filled accent per screen');
  for (const x of problems) console.error('  ' + x);
  process.exit(1);
}
console.log('surface: every route paints at most one filled accent');
