#!/usr/bin/env node
/**
 * Render the report a notice will carry, with the system's own print pipeline.
 *
 * The rule this serves: the image that goes out is the one the system printed, not one
 * composed around the values. So this drives Chrome over the same report page the lab
 * prints, saves the PDF, and tells the app where it is — the app hashes it and binds the
 * approval to those bytes.
 *
 *   BASE=http://127.0.0.1:3322 NOTICE=<noticeId> ORDER=<orderId> node scripts/notice-render.mjs
 */
import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:3322';
const NOTICE = process.env.NOTICE;
const ORDER = process.env.ORDER;
const DIR = process.env.DIR || '/tmp/lab-notices';
const EMAIL = process.env.EMAIL || 'manager@nilelab.eg';
const PASSWORD = process.env.PASSWORD || 'lab-demo-2026';
const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(existsSync);

if (!NOTICE || !ORDER) {
  console.error('NOTICE and ORDER are required');
  process.exit(1);
}

mkdirSync(DIR, { recursive: true });
const file = join(DIR, `notice-${NOTICE}.pdf`);

const browser = await puppeteer.launch({ executablePath: BROWSER, headless: 'new', args: ['--no-sandbox', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
await page.evaluate(async (email, password) => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
}, EMAIL, PASSWORD);

const cookies = await page.cookies();
const cookie = cookies.map(c => `${c.name}=${c.value}`).join('; ');

await page.setViewport({ width: 1240, height: 1754, deviceScaleFactor: 2 });
await page.goto(`${BASE}/dashboard/lab/report/${ORDER}`, { waitUntil: 'networkidle2' });
await new Promise(r => setTimeout(r, 800));
await page.pdf({
  path: file,
  format: 'A4',
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: '<div></div>',
  footerTemplate: '<div style="width:100%;font-size:8px;color:#666;padding:0 10mm;display:flex;justify-content:space-between;direction:rtl;"><span>صفحة <span class="pageNumber"></span> من <span class="totalPages"></span></span><span style="direction:ltr">Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>',
  margin: { top: '10mm', bottom: '14mm', left: '8mm', right: '8mm' },
});
await browser.close();

// hand the file to the app, which hashes it and stores the facts
const res = await fetch(`${BASE}/api/lab/notices/${NOTICE}/attach`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Cookie': cookie },
  body: JSON.stringify({ filePath: file }),
});
const data = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`attach failed: ${data?.error ?? res.status}`);
  process.exit(1);
}
console.log(`${file} -> ${data.fileHash} (${data.fileBytes} bytes)`);
