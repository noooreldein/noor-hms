#!/usr/bin/env node
/**
 * Walk the patient's lab portal, then photograph it.
 *
 * Signs in as the demo patient, lists their orders, opens the released report and an unreleased one,
 * and tries another patient's order id to prove the scope is in the query.
 *
 *   BASE=http://127.0.0.1:3322 node scripts/patient-lab-shots.mjs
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
await page.goto(`${BASE}/patient/login`, { waitUntil: 'networkidle2' });
const login = await page.evaluate(async () => {
  const res = await fetch('/api/patient/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'patient@nilelab.eg', password: 'lab-demo-2026' }),
  });
  return { ok: res.ok, body: await res.json().catch(() => ({})) };
});
console.log('login=', JSON.stringify(login));

const walk = await page.evaluate(async () => {
  const list = await (await fetch('/api/patient/lab/orders')).json();
  const orders = list.orders ?? [];
  const log = [`orders=${orders.length} released=${orders.filter(o => o.released).length}`];
  const released = orders.find(o => o.released);
  const draft = orders.find(o => !o.released);
  if (released) {
    const d = await (await fetch(`/api/patient/lab/orders/${released.id}`)).json();
    log.push(`released values=${d.tests.map(t => `${t.name}=${t.result?.value ?? '—'}`).join(',')} approver=${d.approvedBy}`);
  }
  if (draft) {
    const d = await (await fetch(`/api/patient/lab/orders/${draft.id}`)).json();
    log.push(`draft carries a value=${JSON.stringify(d.tests).includes('"value"')}`);
  }
  const foreign = await fetch('/api/patient/lab/orders/not-mine');
  log.push(`foreign=${foreign.status}`);
  return { log, releasedId: released?.id ?? null, draftId: draft?.id ?? null };
});
console.log(walk.log.join('\n'));

for (const [w, h, tag] of [[1440, 1000, 'desk'], [390, 844, 'phone']]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
  for (const [name, id] of [['orders', null], ['report', walk.releasedId], ['draft', walk.draftId]]) {
    if (name !== 'orders' && !id) continue;
    const path = id ? `/patient/lab/${id}` : '/patient/lab';
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 800));
    const file = `${OUT}/lab-patient-${name}-${tag}.png`;
    await page.screenshot({ path: file });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log(`${file} ${w}px overflow=${overflow}`);
  }
}

await browser.close();
