#!/usr/bin/env node
/**
 * Walk the branch transfer end to end in the demo, then photograph it.
 *
 * Packs a box, dispatches it, answers one barcode as received and one as missing with a reason, then
 * packs a second box that closes cleanly — because a manifest that has never been through a full
 * cycle is a screen nobody has looked at. Screenshots at desk and phone width, and the manifest as a
 * PDF.
 *
 *   BASE=http://127.0.0.1:3322 node scripts/transfers-shots.mjs
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3322';
const OUT = process.env.OUT || '/downloads';
const EMAIL = process.env.EMAIL || 'tech@nilelab.eg';
const PASSWORD = process.env.PASSWORD || 'lab-demo-2026';
const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(existsSync);

const browser = await puppeteer.launch({ executablePath: BROWSER, headless: 'new', args: ['--no-sandbox', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
await page.evaluate(async (email, password) => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
}, EMAIL, PASSWORD);

const flow = await page.evaluate(async () => {
  const post = async (path, body) => {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  };
  const log = [];
  const state = await (await fetch('/api/lab/transfers')).json();
  const ids = (state.worklist ?? []).map(w => w.id);
  log.push(`worklist=${ids.length}`);
  if (!ids.length) return { log, ids };

  // box one: two samples, one arrives and one does not
  const first = await post('/api/lab/transfers', { specimenIds: ids.slice(0, 2), toLab: 'المعمل المركزي — القاهرة', courier: 'محمد السيد' });
  log.push(`pack1=${first.ok ? first.data.number : JSON.stringify(first.data)}`);
  const t1 = first.data;
  log.push(`dispatch1=${(await post(`/api/lab/transfers/${t1.id}`, { action: 'dispatch' })).ok}`);
  const items1 = (await (await fetch(`/api/lab/transfers/${t1.id}`)).json()).items;
  log.push(`receive1=${(await post(`/api/lab/transfers/${t1.id}`, { action: 'receive', barcode: items1[0].barcode, status: 'RECEIVED' })).ok}`);
  // the second barcode is deliberately left unanswered: this is the state the manifest guards
  const closeBlocked = await post(`/api/lab/transfers/${t1.id}`, { action: 'close' });
  log.push(`closeBlocked=${!closeBlocked.ok} reason=${closeBlocked.data.error ?? ''}`);

  // box two: one sample, answered, and the box closes
  if (ids.length > 2) {
    const second = await post('/api/lab/transfers', { specimenIds: ids.slice(2, 3), toLab: 'المعمل المركزي — القاهرة', courier: 'محمد السيد' });
    const t2 = second.data;
    log.push(`pack2=${second.ok ? t2.number : JSON.stringify(second.data)}`);
    await post(`/api/lab/transfers/${t2.id}`, { action: 'dispatch' });
    const items2 = (await (await fetch(`/api/lab/transfers/${t2.id}`)).json()).items;
    await post(`/api/lab/transfers/${t2.id}`, { action: 'receive', barcode: items2[0].barcode, status: 'REJECTED', reason: 'أنبوب EDTA بدل SERUM' });
    log.push(`rejected2=${(await (await fetch(`/api/lab/transfers/${t2.id}`)).json()).items[0].reason}`);
    const closed = await post(`/api/lab/transfers/${t2.id}`, { action: 'close' });
    log.push(`close2=${closed.ok} status=${closed.data.status ?? JSON.stringify(closed.data)}`);
  }
  return { log, openBox: t1.id };
});

console.log(flow.log.join('\n'));

for (const [w, h, tag] of [[1440, 1000, 'desk'], [390, 844, 'phone']]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
  for (const [name, path] of [
    ['transfers', '/dashboard/lab/transfers'],
    ['manifest', `/dashboard/lab/transfers/${flow.openBox}/manifest`],
  ]) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 900));
    const file = `${OUT}/lab-${name}-${tag}.png`;
    await page.screenshot({ path: file, fullPage: name === 'manifest' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log(`${file}  ${w}px  overflow=${overflow}`);
  }
}

// the manifest as it leaves the printer
await page.setViewport({ width: 1100, height: 1400, deviceScaleFactor: 2 });
await page.goto(`${BASE}/dashboard/lab/transfers/${flow.openBox}/manifest`, { waitUntil: 'networkidle2' });
await new Promise(r => setTimeout(r, 900));
await page.emulateMediaType('print');
await page.pdf({ path: `${OUT}/lab-manifest.pdf`, format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } });
console.log(`${OUT}/lab-manifest.pdf`);

await browser.close();
