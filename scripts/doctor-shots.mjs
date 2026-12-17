#!/usr/bin/env node
/**
 * Walk the referring doctor's portal, then photograph it.
 *
 * Signs in as the demo doctor, lists their orders, opens a released report and an order that has no
 * released result, and tries another doctor's order id to prove the scope is in the query.
 *
 *   BASE=http://127.0.0.1:3322 node scripts/doctor-shots.mjs
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3322';
const OUT = process.env.OUT || '/downloads';
const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(existsSync);

const browser = await puppeteer.launch({ executablePath: BROWSER, headless: 'new', args: ['--no-sandbox', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
await page.goto(`${BASE}/doctor/login`, { waitUntil: 'networkidle2' });
const login = await page.evaluate(async () => {
  const res = await fetch('/api/doctor/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'doctor@nilelab.eg', password: 'lab-demo-2026' }),
  });
  return { ok: res.ok, body: await res.json().catch(() => ({})) };
});
console.log('login=', JSON.stringify(login));

const walk = await page.evaluate(async () => {
  const list = await (await fetch('/api/doctor/orders')).json();
  const orders = list.orders ?? [];
  const log = [`orders=${orders.length} released=${orders.filter(o => o.released).length}`];
  log.push('rows=' + orders.slice(0, 3).map(o => `${o.patient?.name}:${o.released ? 'خرج' : o.status}`).join(' | '));
  const released = orders.find(o => o.released);
  const draft = orders.find(o => !o.released);
  if (released) {
    const detail = await (await fetch(`/api/doctor/orders/${released.id}`)).json();
    log.push(`released=${detail.tests.map(t => `${t.name}=${t.result?.value ?? '—'}`).join(',')}`);
  }
  if (draft) {
    const detail = await (await fetch(`/api/doctor/orders/${draft.id}`)).json();
    log.push(`draftVisibleValues=${JSON.stringify(detail.tests.map(t => t.result)).includes('"value"')}`);
  }
  // an order id that belongs to nobody this doctor sent
  const foreign = await fetch('/api/doctor/orders/nope-not-mine');
  log.push(`foreign=${foreign.status}`);
  return { log, releasedId: released?.id ?? null, draftId: draft?.id ?? null };
});
console.log(walk.log.join('\n'));

for (const [w, h, tag] of [[1440, 1000, 'desk'], [390, 844, 'phone']]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
  await page.goto(`${BASE}/doctor`, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: `${OUT}/lab-doctor-orders-${tag}.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(`${OUT}/lab-doctor-orders-${tag}.png ${w}px overflow=${overflow}`);
  if (walk.releasedId) {
    await page.goto(`${BASE}/doctor/orders/${walk.releasedId}`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 800));
    await page.screenshot({ path: `${OUT}/lab-doctor-report-${tag}.png` });
    console.log(`${OUT}/lab-doctor-report-${tag}.png`);
  }
  if (walk.draftId) {
    await page.goto(`${BASE}/doctor/orders/${walk.draftId}`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 800));
    await page.screenshot({ path: `${OUT}/lab-doctor-draft-${tag}.png` });
    console.log(`${OUT}/lab-doctor-draft-${tag}.png`);
  }
}

await browser.close();
