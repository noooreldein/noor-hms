#!/usr/bin/env node
/**
 * Walk the shelf end to end, then photograph it.
 *
 * Receives a lot, consumes from it, tries to consume an expired one and gets refused, disposes the
 * expired lot with a reason, corrects a count, and prints the count sheet — because a stock screen
 * nobody has moved stock through is a screen nobody has looked at.
 *
 *   BASE=http://127.0.0.1:3322 node scripts/supplies-shots.mjs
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
  const list = await (await fetch('/api/lab/supplies')).json();
  const rows = list.supplies ?? [];
  log.push(`items=${rows.length} onHand=${rows.map(r => `${r.code}:${r.onHand}`).join(',')}`);

  const glu = rows.find(r => r.code === 'R-GLU');
  const rec = await post(`/api/lab/supplies/${glu.id}`, { action: 'receive', lotNo: 'GL-2509', quantity: 3, expiresOn: '2027-11-30' });
  log.push(`receive=${rec.ok} lot=${rec.data.lotNo ?? JSON.stringify(rec.data)}`);
  const detail = await (await fetch(`/api/lab/supplies/${glu.id}`)).json();
  const fresh = detail.lots.find(l => l.lotNo === 'GL-2509');
  log.push(`consume=${(await post(`/api/lab/supplies/${glu.id}`, { action: 'consume', lotId: fresh.id, quantity: 2, note: 'شغل الظهر' })).ok}`);
  log.push(`consumeTooMuch=${!(await post(`/api/lab/supplies/${glu.id}`, { action: 'consume', lotId: fresh.id, quantity: 99 })).ok}`);

  const cal = rows.find(r => r.code === 'CAL-CHEM');
  const calDetail = await (await fetch(`/api/lab/supplies/${cal.id}`)).json();
  const expired = calDetail.lots[0];
  const expiredTry = await post(`/api/lab/supplies/${cal.id}`, { action: 'consume', lotId: expired.id, quantity: 1 });
  log.push(`expiredConsumeRefused=${!expiredTry.ok} reason=${expiredTry.data.error ?? ''}`);
  const disposed = await post(`/api/lab/supplies/${cal.id}`, { action: 'dispose', lotId: expired.id, quantity: 2, note: 'انتهى قبل الاستخدام' });
  log.push(`dispose=${disposed.ok}`);
  log.push(`adjust=${(await post(`/api/lab/supplies/${rows.find(r => r.code === 'K-TIPS').id}`, { action: 'adjust', lotId: rows.find(r => r.code === 'K-TIPS').lots[0].id, delta: -2, note: 'الجرد لقى 10' })).ok}`);

  const after = await (await fetch('/api/lab/supplies')).json();
  log.push('after=' + (after.supplies ?? []).map(r => `${r.code}:${r.onHand}${r.belowReorder ? '(حد الطلب)' : ''}`).join(','));
  return { log, gluId: glu.id, calId: cal.id };
});

console.log(flow.log.join('\n'));

for (const [w, h, tag] of [[1440, 1000, 'desk'], [390, 844, 'phone']]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
  await page.goto(`${BASE}/dashboard/lab/supplies`, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 900));
  const file = `${OUT}/lab-supplies-${tag}.png`;
  await page.screenshot({ path: file });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(`${file}  ${w}px  overflow=${overflow}`);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('ريأجنت الجلوكوز'));
    b && b.click();
  });
  await new Promise(r => setTimeout(r, 900));
  await page.screenshot({ path: `${OUT}/lab-supply-detail-${tag}.png` });
  console.log(`${OUT}/lab-supply-detail-${tag}.png`);
}

await page.setViewport({ width: 1100, height: 1400, deviceScaleFactor: 2 });
await page.goto(`${BASE}/dashboard/lab/supplies/count`, { waitUntil: 'networkidle2' });
await new Promise(r => setTimeout(r, 900));
await page.emulateMediaType('print');
await page.pdf({ path: `${OUT}/lab-count-sheet.pdf`, format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } });
console.log(`${OUT}/lab-count-sheet.pdf`);

await browser.close();
