#!/usr/bin/env node
/**
 * One set of captures, taken after the register work, so nothing in it predates it.
 *
 *   BASE=http://127.0.0.1:3322 node scripts/capture-set.mjs
 *
 * For each screen it saves a 1440 and a 390 capture, prints the page overflow at that width, and prints
 * the rendered text of the line that matters on that screen — the message that carries the pictures also
 * carries the words, because a downscaled Arabic screenshot is easy to misread and a string is not.
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { layoutFaults } from './lib/layout-faults.mjs';

/**
 * The pictures have to come from the seed, not from whatever the demo database has drifted into.
 *
 * A capture once showed «تيبس 1000 ميكرون» while the seed said «ميكرولتر», because the demo database
 * held an older row — and a screenshot cannot tell you it is stale. So the set rebuilds the demo from
 * prisma/seed-lab.mjs first; CAPTURE_KEEP_DB=1 skips it when you are capturing a state you just built
 * by hand.
 */
if (!process.env.DATABASE_URL && process.env.CAPTURE_KEEP_DB !== '1') {
  console.error('capture-set: set DATABASE_URL to the demo database — the set reseeds it from prisma/seed-lab.mjs so a picture cannot show a row older than the code');
  process.exit(1);
}

if (process.env.CAPTURE_KEEP_DB !== '1') {
  process.stdout.write('reseeding the demo database from prisma/seed-lab.mjs\n');
  execFileSync('node', ['prisma/seed-lab.mjs'], { stdio: 'inherit', env: process.env });
}

const BASE = process.env.BASE || 'http://127.0.0.1:3322';
const OUT = process.env.OUT || '/downloads';
const BROWSER = process.env.CHROME
  || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(existsSync);

const browser = await puppeteer.launch({ executablePath: BROWSER, headless: 'new', args: ['--no-sandbox', '--font-render-hinting=none'] });

/** Log in through the API the way the screen does, so the cookie is the real one. */
async function signIn(page, kind) {
  const routes = {
    desk: ['/api/auth/login', { email: 'desk@nilelab.eg', password: 'lab-demo-2026' }],
    doctor: ['/api/doctor/auth/login', { email: 'doctor@nilelab.eg', password: 'lab-demo-2026' }],
    patient: ['/api/patient/auth/login', { email: 'patient@nilelab.eg', password: 'lab-demo-2026' }],
  };
  const [url, body] = routes[kind];
  const ok = await page.evaluate(async (u, b) => {
    const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    return r.ok;
  }, url, body);
  if (!ok) throw new Error(`sign-in failed for ${kind}`);
}

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const SCREENS = [
  { name: 'desk-billing', who: 'desk', path: '/dashboard/lab/billing', key: /غير مسدد|إجمالي|فاتورة/ },
  { name: 'home-collection', who: 'desk', path: '/dashboard/lab/collection', key: /زيار|سحب|مندوب/ },
  { name: 'transfers', who: 'desk', path: '/dashboard/lab/transfers', key: /مناوبة|صندوق|باركود/ },
  { name: 'supplies', who: 'desk', path: '/dashboard/lab/supplies', key: /صنف|دفعة|رصيد/ },
  { name: 'doctor-portal', who: 'doctor', path: '/doctor', key: /طلب|تقرير|مريض/ },
  { name: 'doctor-order', who: 'doctor', path: '/doctor', via: /\/doctor\/orders\/[A-Za-z0-9]+/, key: /تقرير|طلب|د\./ },
  { name: 'patient-portal', who: 'patient', path: '/patient/lab', key: /تحليل|تقرير|طلب/ },
  { name: 'patient-assistant', who: 'patient', path: '/patient/assistant', key: /استقبال المعمل/ },
];


const results = [];
for (const screen of SCREENS.filter(s => !ONLY || ONLY.includes(s.name))) {
  for (const [w, h, tag] of [[1440, 1000, 'desk'], [390, 844, 'phone']]) {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
    await page.goto(`${BASE}${screen.path.startsWith('/patient') ? '/patient/login' : screen.path.startsWith('/doctor') ? '/doctor/login' : '/login'}`, { waitUntil: 'networkidle2' });
    await signIn(page, screen.who);
    await page.goto(`${BASE}${screen.path}`, { waitUntil: 'networkidle2' });
    if (screen.via) {
      const href = await page.evaluate((src) => {
        const re = new RegExp(src);
        const a = Array.from(document.querySelectorAll('a[href]')).find(el => re.test(el.getAttribute('href')));
        return a ? a.getAttribute('href') : null;
      }, screen.via.source);
      if (!href) throw new Error(`no link matching ${screen.via} on ${screen.path}`);
      await page.goto(`${BASE}${href}`, { waitUntil: 'networkidle2' });
    }
    await new Promise(r => setTimeout(r, 900));
    const file = `${OUT}/lab-set-${screen.name}-${tag}.png`;
    await page.screenshot({ path: file, fullPage: false });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const faults = await layoutFaults(page);
    const line = await page.evaluate((src) => {
      const re = new RegExp(src);
      const text = document.body.innerText.split('\n').map(l => l.trim()).filter(Boolean);
      return text.find(l => re.test(l)) ?? text[0] ?? '';
    }, screen.key.source);
    results.push({ screen: screen.name, width: w, file, overflow, line, faults });
    await page.close();
  }
}
await browser.close();

for (const r of results) {
  console.log(`${r.screen} @${r.width}  overflow=${r.overflow}  ${r.file}`);
  for (const f of r.faults ?? []) console.log(`    ! ${f.kind}: «${f.text}» in «${f.element}»`);
  console.log(`    «${r.line}»`);
}
