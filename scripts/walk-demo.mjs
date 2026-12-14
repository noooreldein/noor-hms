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
 * Five passes:
 *
 *   1. the bundle, no browser: every patient in `GET /api/patients` must have a captured
 *      file and its vitals;
 *   2. the screens at 1440: every sidebar route and every patient file;
 *   3. the modals and row menus: the controls a buyer clicks after the screen arrives;
 *   4. the portal and the public pages;
 *   5. the same screens at 390 wide, measured: page-level horizontal overflow, and how many
 *      elements sit outside the viewport (inside a scroller or not).
 *
 *   node scripts/walk-demo.mjs
 *   FIXTURES=/tmp/bundle.json node scripts/walk-demo.mjs     # walk a doctored bundle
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
// a full walk takes a couple of minutes; PHASES lets a short-lived shell run it in parts
const PHASES = new Set((process.env.PHASES || 'bundle,screens,modals,portal,narrow').split(','));
const on = name => PHASES.has(name);
// how long a screen gets to arrive; raised by WAIT_MS on a slow machine
const W = Number(process.env.WAIT_MS || 1200);

const ROUTES = [
  '/dashboard', '/dashboard/patients', '/dashboard/appointments', '/dashboard/doctors',
  '/dashboard/prescriptions', '/dashboard/pharmacy', '/dashboard/billing',
  '/dashboard/messages', '/dashboard/reports', '/dashboard/settings',
];
const PORTAL = ['/patient', '/patient/invoices', '/patient/file', '/patient/doctors', '/patient/appointments', '/patient/prescriptions', '/patient/messages'];
const PUBLIC = ['/login', '/register'];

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
const patients = (fixtures['GET /api/patients']?.items ?? []).map(p => p.id).filter(Boolean);
if (!patients.length) fail('bundle', 'GET /api/patients has no patients — the walk has nothing to open');
if (on('bundle')) for (const id of patients) {
  if (!fixtures[`GET /api/patients/${id}`]) fail(`/dashboard/patients/${id}`, 'no captured file in the bundle');
  if (!fixtures[`GET /api/patients/${id}/vitals`]) fail(`/dashboard/patients/${id}`, 'no captured vitals in the bundle');
}

// ---- the static server over dist/ ------------------------------------------------------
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
let errors = [];
page.on('pageerror', e => errors.push(`pageerror: ${String(e.message).slice(0, 100)}`));
page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 100)}`); });

const arrive = async (path, wait = W) => {
  errors = [];
  const response = await page.goto(BASE + path, { waitUntil: 'networkidle2' }).catch(e => ({ status: () => e.message }));
  await s(wait);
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
  if (seen.loading) fail(path, `still loading after ${W}ms — a capture is missing`);
  for (const e of errors.slice(0, 3)) fail(path, e);
  return seen.firstLine;
};

// ---- 2. the screens at 1440 ------------------------------------------------------------
const walked = [];
if (on('screens')) {
  await page.setViewport({ width: 1440, height: 900 });
  for (const route of ROUTES) walked.push({ path: route, first: await arrive(route) });
  for (const id of patients) walked.push({ path: `/dashboard/patients/${id}`, first: await arrive(`/dashboard/patients/${id}`) });
}

// ---- 3. the modals and row menus -------------------------------------------------------
/**
 * A modal is a screen too: it can be empty, or carry the client's fallback message, and a
 * buyer opens it from the row he is already looking at.
 */
const openModal = async (label, path, finder, expectText) => {
  errors = [];
  await page.goto(BASE + path, { waitUntil: 'networkidle2' });
  await s(W);
  const clicked = await page.evaluate(f => {
    // eslint-disable-next-line no-new-func
    const fn = new Function('return (' + f + ')')();
    const el = fn();
    if (!el) return false;
    el.click();
    return true;
  }, finder);
  await s(700);
  if (!clicked) { fail(`${label} (${path})`, 'control not found'); return; }
  const state = await page.evaluate(() => {
    // a modal is [role=dialog]; a row menu is a dropdown that appears with its items
    const dialog = document.querySelector('[role=dialog]')
      ?? [...document.querySelectorAll('.fixed, [role=menu], [data-menu]')].find(d => d.offsetParent && d.innerText.trim().length > 4);
    const text = (dialog?.innerText ?? '').replace(/\s+/g, ' ');
    return { open: !!dialog, len: text.length, text: text.slice(0, 80), dev: /مفيش بيانات للشاشة|في النسخة التجريبية/.test(text) };
  });
  if (!state.open) fail(`${label} (${path})`, 'clicked but no modal opened');
  else if (state.len < 20) fail(`${label} (${path})`, `modal opened empty: "${state.text}"`);
  else if (state.dev) fail(`${label} (${path})`, `modal carries the dev fallback: "${state.text}"`);
  else if (expectText && !state.text.includes(expectText)) fail(`${label} (${path})`, `modal does not say "${expectText}": "${state.text}"`);
  for (const e of errors.slice(0, 2)) fail(`${label} (${path})`, e);
  walked.push({ path: `${path} → ${label}`, first: state.text || 'no modal' });
  await page.keyboard.press('Escape');
  await s(250);
};

const firstPatient = patients[0];
if (on('modals')) {
await openModal('المستخلص', '/dashboard/doctors',
  `() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'المستخلص')`, 'مستخلص');
await openModal('صرف دواء', '/dashboard/pharmacy',
  `() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'صرف دواء')`, 'صرف');
await openModal('زيارة جديدة', `/dashboard/patients/${firstPatient}`,
  `() => [...document.querySelectorAll('button')].find(b => b.textContent.trim().includes('زيارة جديدة'))`, 'تاريخ الزيارة');
await openModal('تعديل البيانات', `/dashboard/patients/${firstPatient}`,
  `() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'تعديل البيانات')`, '');
await openModal('قائمة الصف', '/dashboard/patients',
  `() => { const b = [...document.querySelectorAll('tbody tr button')].find(x => x.textContent.trim() === '⋯' || x.getAttribute('aria-label')); return b ?? document.querySelector('tbody tr button'); }`, '');
}

// ---- 4. the portal and the public pages ------------------------------------------------
if (on('portal')) {
await page.setViewport({ width: 1440, height: 900 });
await page.goto(`${BASE}/patient/login`, { waitUntil: 'networkidle2' });
await s(800);
const portalLogin = await page.evaluate(() => !!document.querySelector('input[type=email]'));
if (!portalLogin) fail('/patient/login', 'no login form');
else {
  await page.type('input[type=email]', process.env.PATIENT_EMAIL || 'ahmed.samir@example.eg');
  await page.type('input[type=password]', process.env.PATIENT_PASSWORD || 'patient-demo-2026');
  await page.click('button.btn-primary');
  await s(1800);
  const at = await page.evaluate(() => location.pathname);
  if (at.includes('login')) fail('/patient/login', 'login did not move past the form (a demo has no server to check a password against)');
  else walked.push({ path: '/patient/login', first: `signed in → ${at}` });
}
for (const route of PORTAL) walked.push({ path: route, first: await arrive(route) });
for (const route of PUBLIC) walked.push({ path: route, first: await arrive(route) });
}

// ---- 5. the same screens at 390, measured ---------------------------------------------
const narrow = [];
if (on('narrow')) {
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
for (const route of [...ROUTES, `/dashboard/patients/${firstPatient}`, ...PORTAL]) {
  await page.goto(BASE + route, { waitUntil: 'networkidle2' });
  await s(W);
  const m = await page.evaluate(() => {
    const vw = window.innerWidth;
    // the nav is an off-canvas drawer at this width and the strip scrolls on purpose;
    // neither is content pushed past the viewport
    const chrome = el => {
      for (let n = el.parentElement; n; n = n.parentElement) {
        const tag = n.tagName.toLowerCase();
        if (tag === 'nav' || tag === 'aside' || tag === 'header') return true;
        const ox = getComputedStyle(n).overflowX;
        if (ox === 'auto' || ox === 'scroll') return true;
      }
      return false;
    };
    const inScroller = chrome;
    let outside = 0, outsideInScroller = 0;
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.right > vw + 1) { if (inScroller(el)) outsideInScroller += 1; else outside += 1; }
    }
    return {
      pageOverflow: document.documentElement.scrollWidth - vw,
      outside, outsideInScroller,
      dev: /مفيش بيانات للشاشة|في النسخة التجريبية/.test(document.body.innerText),
    };
  });
  narrow.push({ path: route, ...m });
  if (m.pageOverflow > 1) fail(`${route} @390`, `the page scrolls sideways by ${m.pageOverflow}px`);
  if (m.outside > 0) fail(`${route} @390`, `${m.outside} element(s) outside the viewport and not in a scroller`);
  if (m.dev) fail(`${route} @390`, 'dev fallback at 390');
}
}

await browser.close();
server.close();

// ---- report --------------------------------------------------------------------------
for (const w of walked) console.log(`${problems.some(p => p.screen === w.path || p.screen.startsWith(w.path + ' ')) ? 'FAIL' : 'ok  '} ${w.path} — ${w.first}`);
console.log('\n390 wide (page overflow / elements outside the viewport, not in a scroller / inside a scroller):');
for (const n of narrow) console.log(`  ${String(n.pageOverflow).padStart(4)}px  ${String(n.outside).padStart(3)}  ${String(n.outsideInScroller).padStart(4)}  ${n.path}`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error(`  ${p.screen}: ${p.what}`);
  process.exit(1);
}
console.log(`\nwalked ${walked.length} screens and modals, ${patients.length} patient files, ${narrow.length} screens at 390 — no dev fallback, no stuck loading, no errors, nothing outside the viewport`);
