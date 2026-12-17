#!/usr/bin/env node
/**
 * The paper must not move without somebody saying so.
 *
 * The doors check proves the two doors agree with each other. That leaves one case it is blind to by
 * construction: change <ReportDocument> and both doors change together, so the diff passes while the
 * report the lab approved has quietly become a different report. So the words of one approved report
 * are committed here as a fixture, and the printed page is compared against it line for line.
 *
 * The fixture is not a snapshot of whatever the renderer does today — it is the paper somebody read and
 * approved. When it legitimately changes, it changes in the same commit as the reason, which is the
 * point: the diff on this file is the review.
 *
 * What is normalised away, and only this: values that move with the clock or the sequence — dates,
 * times, the report and file numbers, the specimen barcode. Everything else is compared exactly,
 * including the order of the lines, the labels, the units, the ranges and the approval sentence.
 *
 *   DOORS_BASE_URL=http://127.0.0.1:3100 DATABASE_URL=… node scripts/check-report-golden.mjs
 *   GOLDEN_UPDATE=1 … node scripts/check-report-golden.mjs      # rewrite the fixture, deliberately
 *
 * It needs a running app, a seeded database and python3 with pymupdf, so it runs in the harness's world
 * with the doors check. Without them it says SKIP and exits 0; DOORS_STRICT=1 makes that a failure.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.DOORS_BASE_URL || process.env.BASE || 'http://127.0.0.1:3322';
const STRICT = process.env.DOORS_STRICT === '1';
const FIXTURE = process.env.GOLDEN_FIXTURE || 'scripts/fixtures/report-golden.txt';
const DOCTOR_EMAIL = process.env.DOORS_DOCTOR || 'doctor@nilelab.eg';

function skip(why) {
  process.stdout.write(`golden: SKIP — ${why}\n`);
  if (STRICT) {
    process.stdout.write('golden: DOORS_STRICT=1, so a skip is a failure\n');
    process.exit(1);
  }
  process.exit(0);
}

async function reachable(url) {
  try {
    const r = await fetch(`${url}/login`, { signal: AbortSignal.timeout(4000) });
    return r.ok || r.status < 500;
  } catch {
    return false;
  }
}

function hasPymupdf() {
  try {
    execFileSync('python3', ['-c', 'import pymupdf'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Everything that moves on its own is replaced by a word that says so. Nothing else is touched. */
function normalise(text) {
  return text
    .split('\n')
    .map(line => line
      .replace(/\d{2}\/\d{2}\/\d{4}/g, '<تاريخ>')
      .replace(/\b\d{1,2}:\d{2}\b/g, '<وقت>')
      .replace(/SP-\d+/g, '<باركود>')
      .replace(/(رقم التقرير:?\s*)\d+/g, '$1<رقم>')
      .replace(/(رقم الملف:\s*)\d+/g, '$1<ملف>')
      .trimEnd())
    .join('\n')
    .trim();
}

async function releasedOrder() {
  if (process.env.ORDER) return process.env.ORDER;
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.$queryRawUnsafe(
      `select o.id from "LabOrder" o join "DoctorUser" du on du."doctorId" = o."orderingDoctorId"
       where o.status = 'RELEASED' and du.email = $1 order by o."releasedAt" desc limit 1`,
      DOCTOR_EMAIL,
    );
    return rows[0]?.id ?? null;
  } finally {
    await prisma.$disconnect();
  }
}

if (!(await reachable(BASE))) skip(`no app answering on ${BASE}`);
if (!hasPymupdf()) skip('python3 cannot import pymupdf, so the PDF cannot be read back');

const order = await releasedOrder();
if (!order) skip(`no released lab order for ${DOCTOR_EMAIL} in this database (seed it: node prisma/seed-lab.mjs)`);

const dir = mkdtempSync(join(tmpdir(), 'golden-'));
const pdf = join(dir, 'report.pdf');
try {
  execFileSync('node', ['scripts/print-report.mjs'], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, BASE, ORDER: order, OUT: pdf, AS: 'lab' },
  });
  const raw = execFileSync('python3', ['-c', `
import sys, pymupdf
doc = pymupdf.open(sys.argv[1])
print('\\n'.join(p.get_text('text') for p in doc))
`, pdf], { encoding: 'utf8' });
  const actual = normalise(raw);

  if (process.env.GOLDEN_UPDATE === '1') {
    writeFileSync(FIXTURE, `${actual}\n`, 'utf8');
    process.stdout.write(`golden: fixture rewritten from order ${order} — commit it with the reason the paper moved\n`);
    process.exit(0);
  }

  if (!existsSync(FIXTURE)) {
    process.stdout.write(`golden: FAIL — no fixture at ${FIXTURE} (GOLDEN_UPDATE=1 writes one)\n`);
    process.exit(1);
  }
  const expected = readFileSync(FIXTURE, 'utf8').trim();
  if (expected === actual) {
    process.stdout.write(`golden: ok — order ${order}, ${actual.split('\n').length} lines match the approved report\n`);
    process.exit(0);
  }

  const a = expected.split('\n');
  const b = actual.split('\n');
  process.stdout.write(`golden: FAIL — the printed report no longer matches the approved one (${FIXTURE})\n`);
  let shown = 0;
  for (let i = 0; i < Math.max(a.length, b.length) && shown < 10; i += 1) {
    if (a[i] !== b[i]) {
      process.stdout.write(`  line ${i + 1}:\n    approved «${a[i] ?? ''}»\n    printed  «${b[i] ?? ''}»\n`);
      shown += 1;
    }
  }
  if (a.length !== b.length) process.stdout.write(`  the approved report has ${a.length} lines, the printed one ${b.length}\n`);
  process.exit(1);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
