#!/usr/bin/env node
/**
 * Print a collector's route sheet to PDF the way the browser's own print dialog would.
 *
 *   BASE=http://127.0.0.1:3322 DAY=2026-12-17 [COLLECTOR="هدى"] node scripts/route-pdf.mjs
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3322';
const DAY = process.env.DAY || new Date().toISOString().slice(0, 10);
const COLLECTOR = process.env.COLLECTOR || '';
const OUT = process.env.OUT || '/downloads/lab-route.pdf';
const EMAIL = process.env.EMAIL || 'manager@nilelab.eg';
const PASSWORD = process.env.PASSWORD || 'lab-demo-2026';
const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(existsSync);

const browser = await puppeteer.launch({ executablePath: BROWSER, headless: 'new', args: ['--no-sandbox', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
await page.evaluate(async (email, password) => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
}, EMAIL, PASSWORD);
await page.setViewport({ width: 1240, height: 1754, deviceScaleFactor: 2 });
const qs = new URLSearchParams({ day: DAY, ...(COLLECTOR ? { collector: COLLECTOR } : {}) });
await page.goto(`${BASE}/dashboard/lab/collection/route?${qs}`, { waitUntil: 'networkidle2' });
await new Promise(r => setTimeout(r, 800));
await page.screenshot({ path: OUT.replace(/\.pdf$/, '.png'), fullPage: true });
await page.pdf({ path: OUT, format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } });
console.log(OUT);
await browser.close();
