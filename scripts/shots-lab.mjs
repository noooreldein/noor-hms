#!/usr/bin/env node
/**
 * Screenshots of the lab screens at a desk width and a phone width.
 *
 * Both widths are taken because the technician's screen is often a phone at the
 * bench and a monitor at the desk, and a layout that only works at 1440 has not
 * been looked at.
 *
 *   BASE=http://127.0.0.1:3322 node scripts/shots-lab.mjs
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3322';
const OUT = process.env.OUT || '/downloads';
const EMAIL = process.env.EMAIL || 'tech@nilelab.eg';
const PASSWORD = process.env.PASSWORD || 'lab-demo-2026';
const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(existsSync);

const SHOTS = [
  ['worklist', '/dashboard/lab/worklist'],
  ['entry', '/dashboard/lab/entry/SP-100247'],
  ['entry2', '/dashboard/lab/entry/SP-100243'],
  ['authorise', '/dashboard/lab/authorise'],
  ['critical', '/dashboard/lab/critical'],
  ['sections', '/dashboard/lab/sections'],
  ['notices', '/dashboard/lab/notices'],
  ['catalogue', '/dashboard/lab/catalogue'],
  ['order-new', '/dashboard/lab/orders/new'],
];
const WIDTHS = [[1440, 1000, 'desk'], [390, 844, 'phone']];

const browser = await puppeteer.launch({ executablePath: BROWSER, headless: 'new', args: ['--no-sandbox', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
await page.evaluate(async (email, password) => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
}, EMAIL, PASSWORD);

for (const [w, h, tag] of WIDTHS) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
  for (const [name, path] of SHOTS) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 700));
    const file = `${OUT}/lab-${name}-${tag}.png`;
    await page.screenshot({ path: file, fullPage: false });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log(`${file}  ${w}px  overflow=${overflow}`);
  }
}
await browser.close();
