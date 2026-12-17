#!/usr/bin/env node
/**
 * Print a report the way the lab's own renderer does, not the way a browser's print dialog does.
 *
 * Chrome's print pipeline writes Arabic in visual order: a haraka detaches from its letter, a lam-alef
 * ligature loses its alef, and a word read down the page comes back reversed when the text is
 * extracted. A report a lab may have to defend has to survive being copied out of the PDF, so the page
 * is rendered here instead: the same DOM the screen shows, laid out by WeasyPrint (Pango/HarfBuzz
 * shaping, a real text layer), then corrected by scripts/pdf/text-layer.py so every glyph says the
 * character the font says it is.
 *
 *   BASE=http://127.0.0.1:3322 ORDER=<orderId> OUT=/downloads/report.pdf node scripts/print-report.mjs
 *
 * The page itself is unchanged by the correction: only the text layer is rewritten, and a pixel
 * comparison of the render before and after the pass is part of the test.
 */
import puppeteer from 'puppeteer-core';
import { existsSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:3322';
const ORDER = process.env.ORDER;
const OUT = process.env.OUT || '/downloads/lab-report.pdf';
const AS = process.env.AS === 'doctor' ? 'doctor' : 'lab';
const EMAIL = process.env.EMAIL || (AS === 'doctor' ? 'doctor@nilelab.eg' : 'manager@nilelab.eg');
const PASSWORD = process.env.PASSWORD || 'lab-demo-2026';
const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(existsSync);

if (!ORDER) {
  console.error('print-report: set ORDER to the order id');
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), 'print-report-'));
const browser = await puppeteer.launch({ executablePath: BROWSER, headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
// two doors to the same document: the lab's own screen, and the referring doctor's portal. The route
// differs, the document does not — both render <ReportDocument>.
const signInPath = AS === 'doctor' ? '/api/doctor/auth/login' : '/api/auth/login';
await page.goto(`${BASE}${AS === 'doctor' ? '/doctor/login' : '/login'}`, { waitUntil: 'networkidle2' });
const ok = await page.evaluate(async (path, email, password) => {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  return r.ok;
}, signInPath, EMAIL, PASSWORD);
if (!ok) throw new Error('print-report: sign-in failed');

await page.goto(`${BASE}${AS === 'doctor' ? '/doctor/report' : '/dashboard/lab/report'}/${ORDER}`, { waitUntil: 'networkidle2' });
await page.waitForFunction(() => document.body.innerText.includes('تقرير'), { timeout: 15000 });
// the DOM the screen shows, with the page's own stylesheet, is the document
const html = await page.evaluate(() => {
  const head = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map(el => el.outerHTML).join('\n');
  // the shaping features that keep lam-alef in the text layer: with them on, «الإفراج» extracts as
  // «اإلفراج» because the ligature glyph carries no alef of its own
  // the app's web fonts are not installed for a renderer outside the browser, so the stack names the
  // fonts that are: an Arabic face for the words, DejaVu for digits and Latin, and no lam-alef ligature
  // glyphs, because that glyph carries no alef of its own in the text layer
  // The page's identity block is `grid ... sm:grid-cols-2`. A browser honours that inside the print
  // media query; this renderer does not, and a stacked block costs four extra lines on every report —
  // which is the difference between one page and two for a report with many tests. So the print
  // stylesheet states the two columns outright instead of hoping the utility class survives.
  const shaping = '<style>body, body *{font-family:"Noto Naskh Arabic","DejaVu Sans",sans-serif;'
    + 'font-feature-settings:"rlig" 0, "liga" 0, "calt" 0;}'
    + '.grid{display:grid !important;grid-template-columns:repeat(2,minmax(0,1fr)) !important;}'
    + '.grid > *{min-width:0;}'
    // a report that runs to two pages must say so on both: a page that goes missing silently is a
    // patient holding half a result. Chrome's print dialog put this in the margin for free; a renderer
    // has to be told.
    + '@page{@bottom-right{content:"صفحة " counter(page) " من " counter(pages);'
    + 'font-family:"Noto Naskh Arabic","DejaVu Sans",sans-serif;font-size:9px;color:#6b7280;}}'
    + '</style>';
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">${head}${shaping}</head><body>${document.body.innerHTML}</body></html>`;
});
const text = await page.evaluate(() => document.body.innerText);
await browser.close();

/** The facts a running header repeats on every page, read from the document itself. */
function runningFacts(text) {
  const grab = (re) => (text.match(re) ?? [])[1]?.trim() ?? '';
  return {
    patient: grab(/المريض:\s*([^\n·]+)/),
    file: grab(/رقم الملف:\s*([^\n·]+)/),
    report: grab(/رقم التقرير:\s*([^\n]+)/),
    unreleased: /لم تُفرج بعد/.test(text),
  };
}

const facts = runningFacts(text);
const headerLine = [
  facts.patient ? `المريض: ${facts.patient}` : '',
  facts.file ? `الملف: ${facts.file}` : '',
  facts.report ? `التقرير: ${facts.report}` : '',
].filter(Boolean).join(' · ');
const markerLine = facts.unreleased ? 'النتائج غير مُفرجة — لا تُسلَّم للمريض قبل الإفراج' : '';

const htmlPath = join(dir, 'page.html');
const rawPdf = join(dir, 'raw.pdf');
writeFileSync(htmlPath, html, 'utf8');

// the page's stylesheet is a link to the running app, so the renderer needs the base URL to fetch it;
// without it the page comes out unstyled and the layout is not the one anybody approved
// The running header and the release marker are paper furniture, and they belong on the pages that do
// not already say these things. Page one carries the identity block, so repeating the same three values
// eight millimetres above them is the duplicate-name fault in a new place; the header and the marker
// start on page two. The marker gets its own margin box in warn ink rather than a second line under the
// header, because two statements in one box share one colour and the warning has to be read at a glance.
const headerCss = headerLine
  ? `content: ${JSON.stringify(headerLine)};font-family:"Noto Naskh Arabic","DejaVu Sans",sans-serif;`
    + 'font-size:8.5px;color:#6b7280;text-align:center;'
  : 'content: none;';
const markerCss = markerLine
  ? `content: ${JSON.stringify(markerLine)};font-family:"Noto Naskh Arabic","DejaVu Sans",sans-serif;`
    + 'font-size:8.5px;font-weight:700;color:#b45309;text-align:center;'
  : 'content: none;';
const running = `<style>
@page{
  margin: 18mm 12mm 14mm;
  ${markerLine ? `@top-center{${markerCss}}` : `@top-center{${headerCss}}`}
  ${markerLine ? `@top-left{${headerCss}}` : ''}
}
@page :first{
  margin-top: 12mm;
  @top-center{content: none;}
  @top-left{content: none;}
}
</style>`;
const withRunning = html.replace('</head>', `${running}</head>`);
writeFileSync(htmlPath, withRunning, 'utf8');

execFileSync('python3', ['-c', `
import weasyprint, sys
weasyprint.HTML(filename=sys.argv[1], base_url=sys.argv[3]).write_pdf(sys.argv[2])
`, htmlPath, rawPdf, `${BASE}/`], { stdio: 'inherit' });
execFileSync('python3', ['scripts/pdf/text-layer.py', rawPdf, OUT], { stdio: 'inherit' });

writeFileSync(`${OUT}.txt`, text, 'utf8');
process.stdout.write(`${OUT}\n`);
