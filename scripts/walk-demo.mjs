#!/usr/bin/env node
/**
 * Walk the demo the way a buyer does, and fail when a screen does not arrive.
 *
 * The demo is a static export that answers from a bundle of captured `/api/*` responses
 * (demo/fixtures.json). A route that was never captured does not error: the screen sits on
 * «جاري تحميل الملف...» forever, or prints the client's own fallback — «مفيش بيانات للشاشة
 * دي في النسخة التجريبية (GET /api/patients/<id>/vitals)». Both shipped, and both were
 * found by a person reading a screen, which is the wrong way to find them.
 *
 * So this gate is two passes:
 *
 *   1. the bundle: every patient in `GET /api/patients` must have a file and its vitals,
 *      checked without a browser, so a missing capture fails in a second;
 *   2. the screens: load every sidebar route and every patient file from dist/ and fail on
 *      a dev-fallback message, a loading state that never resolves, a console or page
 *      error, or an HTTP error.
 *
 *   node scripts/walk-demo.mjs                 # walks dist/ as built
 *   FIXTURES=demo/fixtures.json node scripts/walk-demo.mjs
 */
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync)
  || 'google-chrome';

const ROOT = process.cwd();
const DIST = resolve(process.env.DIST || join(ROOT, 'dist'));
const FIXTURES = resolve(process.env.FIXTURES || join(ROOT, 'demo/fixtures.json'));
const PORT = Number(process.env.WALK_PORT || 3311);
const s = ms => new Promise(r => setTimeout(r, ms));

const ROUTES = [
  '/dashboard', '/dashboard/patients', '/dashboard/appointments', '/dashboard/doctors',
  '/dashboard/prescriptions', '/dashboard/pharmacy', '/dashboard/billing',
  '/dashboard/messages', '/dashboard/reports', '/dashboard/settings',
];

/** The client's own message when it has no answer for a route. It must never ship. */
const DEV_FALLBACK = /مفيش بيانات للشاشة|في النسخة التجريبية/;
const LOADING = /جاري التحميل|جاري تحميل/;

const problems = [];
const fail = (screen, what) => problems.push({ screen, what });

// ---- 1. the bundle -------------------------------------------------------------------
if (!existsSync(FIXTURES)) {
  console.error(`no fixtures at ${FIXTURES} — build the demo first (node scripts/make-demo-fixtures.mjs)`);
  process.exit(2);
}
const bundle = JSON.parse(readFileSync(FIXTURES, 'utf8'));
const fixtures = bundle.fixtures ?? bundle;
const patientList = fixtures['GET /api/patients'];
const patients = (patientList?.items ?? []).map(p => p.id).filter(Boolean);
if (!patients.length) fail('bundle', 'GET /api/patients has no patients — the walk has nothing to open');

for (const id of patients) {
  if (!fixtures[`GET /api/patients/${id}`]) fail(`/dashboard/patients/${id}`, 'no captured file in the bundle');
  if (!fixtures[`GET /api/patients/${id}/vitals`]) fail(`/dashboard/patients/${id}`, 'no captured vitals in the bundle');
}

// ---- 2. the screens ------------------------------------------------------------------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = join(DIST, url);
  if (!extname(file) && existsSync(`${file}.html`)) file = `${file}.html`;
  try {
    const body = readFileSync(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
});
await new Promise(r => server.listen(PORT, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${PORT}`;

const browser = await puppeteer.launch({ executablePath: BROWSER, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });

let errors = [];
page.on('pageerror', e => errors.push(`pageerror: ${String(e.message).slice(0, 100)}`));
page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 100)}`); });

const walk = async (path) => {
  errors = [];
  const response = await page.goto(BASE + path, { waitUntil: 'networkidle2' }).catch(e => ({ status: () => e.message }));
  await s(1800);
  const status = typeof response?.status === 'function' ? response.status() : 0;
  if (status >= 400) fail(path, `HTTP ${status}`);
  const seen = await page.evaluate(() => {
    const text = document.body.innerText;
    return {
      devFallback: text.match(/مفيش بيانات للشاشة[^\n]{0,90}/)?.[0] ?? null,
      loading: /جاري التحميل|جاري تحميل/.test(text),
      firstLine: (document.querySelector('main')?.innerText ?? text).replace(/\s+/g, ' ').slice(0, 60),
    };
  });
  if (seen.devFallback) fail(path, `dev fallback: ${seen.devFallback}`);
  if (seen.loading) fail(path, 'still loading after 1.8s — a capture is missing');
  for (const e of errors.slice(0, 3)) fail(path, e);
  return seen.firstLine;
};

const walked = [];
for (const route of ROUTES) walked.push({ path: route, first: await walk(route) });
for (const id of patients) walked.push({ path: `/dashboard/patients/${id}`, first: await walk(`/dashboard/patients/${id}`) });

await browser.close();
server.close();

// ---- report --------------------------------------------------------------------------
for (const w of walked) console.log(`${problems.some(p => p.screen === w.path) ? 'FAIL' : 'ok  '} ${w.path} — ${w.first}`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error(`  ${p.screen}: ${p.what}`);
  process.exit(1);
}
console.log(`\nwalked ${walked.length} screens, ${patients.length} patient files, no dev fallback, no stuck loading, no errors`);
