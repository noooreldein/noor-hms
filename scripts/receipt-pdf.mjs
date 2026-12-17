#!/usr/bin/env node
/**
 * Print a payment receipt to PDF the way the browser's own print dialog would.
 *
 *   BASE=http://127.0.0.1:3322 PAYMENT=<paymentId> node scripts/receipt-pdf.mjs
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3322';
const PAYMENT = process.env.PAYMENT;
const OUT = process.env.OUT || '/downloads/lab-receipt.pdf';
const EMAIL = process.env.EMAIL || 'desk@nilelab.eg';
const PASSWORD = process.env.PASSWORD || 'lab-demo-2026';
const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(existsSync);

if (!PAYMENT) {
  console.error('PAYMENT is required (a payment id)');
  process.exit(1);
}

const browser = await puppeteer.launch({ executablePath: BROWSER, headless: 'new', args: ['--no-sandbox', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2' });
await page.evaluate(async (email, password) => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
}, EMAIL, PASSWORD);
await page.setViewport({ width: 1240, height: 1754, deviceScaleFactor: 2 });
await page.goto(`${BASE}/dashboard/lab/receipt/${PAYMENT}`, { waitUntil: 'networkidle2' });
await new Promise(r => setTimeout(r, 800));
await page.screenshot({ path: OUT.replace(/\.pdf$/, '.png'), fullPage: true });
await page.pdf({ path: OUT, format: 'A5', printBackground: true, margin: { top: '8mm', bottom: '8mm', left: '6mm', right: '6mm' } });
console.log(OUT);
await browser.close();
