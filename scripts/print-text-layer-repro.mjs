#!/usr/bin/env node
/**
 * The Arabic text-layer repro: does a renderer write logical order or visual order?
 *
 * A PDF that renders correctly can still be broken: if the text is stored in visual order, a search
 * finds nothing, a copy gives reversed strings, and a screen reader reads nonsense. The page looks
 * fine, which is why this is easy to miss and worth a script.
 *
 * This prints one line of Arabic with Chrome's print pipeline and reports what an extractor finds.
 * Run it before changing the print path, and run the same line through the replacement renderer and
 * compare: the strings must come back exactly, not merely look right.
 *
 *   node scripts/print-text-layer-repro.mjs
 *   python3 -c "import pymupdf; print(pymupdf.open('/tmp/ar-repro-chrome.pdf')[0].get_text())"
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';

const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(existsSync);
const OUT = process.env.OUT || '/tmp/ar-repro-chrome.pdf';

/** The words are chosen to expose reversal and ligature damage, not to read nicely. */
export const PROBE_LINE = 'أنثى · الإفراج · الهيموجلوبين · إلكترونيًا · معمل النيل';
export const PROBE_WORDS = ['أنثى', 'الإفراج', 'الهيموجلوبين', 'إلكترونيًا', 'معمل'];

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>repro</title>
<style>body{font-family:'Noto Naskh Arabic','DejaVu Sans',serif;font-size:18px}</style></head>
<body><p>${PROBE_LINE}</p></body></html>`;

const browser = await puppeteer.launch({ executablePath: BROWSER, headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({ path: OUT, format: 'A4' });
await browser.close();

console.log(OUT);
console.log('Extract it and check these strings appear exactly:', PROBE_WORDS.join(' · '));
