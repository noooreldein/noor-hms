#!/usr/bin/env node
/**
 * Build the public demo's data by asking the app, not by reading the database.
 *
 * Every screen in HMS answers from `/api/*`. The demo has no server, so the client reads a bundle
 * of answers instead — and those answers are produced here by calling the running app against a
 * freshly seeded database. That is the difference that matters: the demo carries the numbers the
 * product computes (`outstandingMinor`, the waiting minutes, the pharmacy shelf summary) rather
 * than a dump of the stored columns, which is exactly the version we spent a day proving was
 * sometimes wrong.
 *
 * Two refusals, both deliberate:
 *   - it will not run against a database it did not create and seed itself, so it cannot pick up
 *     anything of the clinic's;
 *   - after seeding it reads every person in the database and stops if a name is not one the demo
 *     invented (prisma/demo-names.mjs). A demo shown to clinics must not be able to carry a real
 *     patient, and "I checked" is not a mechanism.
 *
 *   node scripts/make-demo-fixtures.mjs
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { DEMO_NAMES } from '../prisma/demo-names.mjs';

const DB = process.env.DEMO_DB || 'hms_demo';
const PORT = process.env.DEMO_PORT || '3200';
const BASE = `http://127.0.0.1:${PORT}`;
const PSQL = process.env.PSQL || '/usr/bin/psql';
const PG = `-h 127.0.0.1 -p 5433 -U postgres`;
const DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:5433/${DB}?schema=public`;
const SHA = process.env.BUILD_SHA || 'dev';
const s = ms => new Promise(r => setTimeout(r, ms));

const psql = (sql, db = DB) => execFileSync(PSQL, [...PG.split(' '), '-d', db, '-tAc', sql], { encoding: 'utf8' }).trim();

// 1. a database of our own, migrated and seeded by the demo's own seed
console.log(`· recreating ${DB}`);
psql(`DROP DATABASE IF EXISTS ${DB}`, 'postgres');
psql(`CREATE DATABASE ${DB}`, 'postgres');
execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env: { ...process.env, DATABASE_URL }, stdio: 'inherit' });
execFileSync('node', ['prisma/seed-demo.mjs'], { env: { ...process.env, DATABASE_URL }, stdio: 'inherit' });

// 2. nobody in this database may be a name the demo did not invent
const seen = [
  ...psql(`SELECT name FROM "Patient"`).split('\n'),
  ...psql(`SELECT name FROM "Doctor"`).split('\n'),
  ...psql(`SELECT name FROM "User"`).split('\n'),
].map(n => n.trim()).filter(Boolean);
const foreign = seen.filter(name => !DEMO_NAMES.has(name));
if (foreign.length) {
  console.error(`REFUSING: ${foreign.length} name(s) in ${DB} are not names the demo invented:`);
  for (const n of foreign.slice(0, 10)) console.error('  ' + n);
  process.exit(1);
}
console.log(`· ${seen.length} people, all invented by the demo`);

// 3. the app, against that database
const server = spawn('npm', ['start'], {
  env: { ...process.env, AUTH_SECRET: 'demo-local-secret-not-for-production-0123456789abcdef', DATABASE_URL, PORT },
  stdio: 'ignore', detached: true,
});
const stop = () => { try { process.kill(-server.pid, 'SIGTERM'); } catch {} };
process.on('exit', stop);

for (let i = 0; i < 60; i += 1) {
  try { const r = await fetch(BASE + '/login'); if (r.ok) break; } catch {}
  await s(1000);
}

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
const fixtures = {};
const capture = async (path) => {
  const body = await page.evaluate(async p => {
    const r = await fetch(p);
    return { ok: r.ok, status: r.status, json: await r.json().catch(() => null) };
  }, path);
  if (!body.ok || body.json == null) { console.error(`  MISS ${path} (${body.status})`); return null; }
  fixtures[`GET ${path}`] = body.json;
  return body.json;
};

// staff
await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('input[type=email]');
await page.type('input[type=email]', 'hoda@nileclinic.eg');
await page.type('input[type=password]', 'clinic-demo-2026');
await page.click('button.btn-primary');
await page.waitForFunction(() => location.pathname.startsWith('/dashboard'));

const staff = ['/api/dashboard', '/api/appointments', '/api/appointments?status=SCHEDULED', '/api/patients',
  '/api/doctors', '/api/medicines', '/api/invoices', '/api/prescriptions', '/api/reports', '/api/reports/daily',
  '/api/cash', '/api/chat/threads', '/api/chat/unread', '/api/settings', '/api/clinic-hours', '/api/dispenses'];
for (const p of staff) await capture(p);

const doctorId = fixtures['GET /api/doctors']?.items?.[0]?.id ?? fixtures['GET /api/doctors']?.[0]?.id;
if (doctorId) await capture(`/api/queue?doctorId=${doctorId}`);
const patientId = fixtures['GET /api/patients']?.items?.[0]?.id;
const invoiceId = fixtures['GET /api/invoices']?.items?.[0]?.id;
const apptId = fixtures['GET /api/appointments']?.items?.[0]?.id;
const medicineId = fixtures['GET /api/medicines']?.items?.[0]?.id;
// every patient in the list opens a file in the demo, so every file is captured: one
// patient was enough for the numbers and left the other eight screens spinning forever
const patientIds = (fixtures['GET /api/patients']?.items ?? []).map(p => p.id).filter(Boolean);
for (const id of patientIds) {
  await capture(`/api/patients/${id}`);
  // the file's vitals panel asks its own endpoint; without it the panel printed
  // «مفيش بيانات للشاشة دي في النسخة التجريبية» on every patient
  await capture(`/api/patients/${id}/vitals`);
}
if (invoiceId) await capture(`/api/invoices/${invoiceId}`);
if (medicineId) await capture(`/api/medicines/${medicineId}/movements?pageSize=100`);
if (doctorId) await capture(`/api/doctors/${doctorId}/share`);

// the patient portal, only the invoices screen: the balance is the thing worth showing
await page.goto(BASE + '/patient/login', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('input[type=email]');
await page.type('input[type=email]', 'ahmed.samir@example.eg');
await page.type('input[type=password]', 'patient-demo-2026');
await page.click('button.btn-primary');
await s(1200);
// the portal's own screens, not just the invoices one: /patient/file sat on
// «جاري تحميل ملفك الطبي...» because its endpoint was never captured
for (const p of ['/api/patient/me', '/api/patient/invoices', '/api/patient/file',
  '/api/patient/appointments', '/api/patient/prescriptions', '/api/patient/queue',
  // the public doctor list the portal's «ابحث عن دكتور» opens; without it that screen
  // showed «مفيش بيانات للشاشة دي في النسخة التجريبية (GET /api/public/doctors)»
  '/api/public/doctors']) await capture(p);

await browser.close();
stop();

const out = resolve('demo/fixtures.json');
mkdirSync('demo', { recursive: true });
writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), buildSha: SHA, database: DB, fixtures }, null, 1));
console.log(`· wrote ${out}: ${Object.keys(fixtures).length} fixture(s), sha ${SHA}`);
