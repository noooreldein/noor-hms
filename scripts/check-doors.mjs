#!/usr/bin/env node
/**
 * The two print doors must produce the same document.
 *
 * A released report leaves the lab two ways: the lab's own screen, and the referring doctor's portal.
 * They are separate routes with separate sign-ins and separate queries, and they both end at
 * <ReportDocument>. That is a claim about code, and this is the check that holds it: print one released
 * order through both doors, extract the words from each PDF, and fail if the words differ.
 *
 * The comparison is on extracted text, not on the page picture, because the words are what a lab is
 * asked to defend: a report that reads the same on both screens but copies out differently is two
 * documents wearing one name.
 *
 *   DOORS_BASE_URL=http://127.0.0.1:3100 DATABASE_URL=… node scripts/check-doors.mjs
 *   ORDER=<id> … node scripts/check-doors.mjs          # print a specific order
 *
 * It needs a running app, a database holding a released lab order, and python3 with pymupdf — so it
 * lives with the harness, which is the only place all three are true, rather than in the unit tests.
 * Without the app or pymupdf it says SKIP and exits 0; DOORS_STRICT=1 turns that skip into a failure,
 * which is how verify.sh runs it: there the app is supposed to be up, so a missing app is a defect.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.DOORS_BASE_URL || process.env.BASE || 'http://127.0.0.1:3322';
const STRICT = process.env.DOORS_STRICT === '1';

function skip(why) {
  process.stdout.write(`doors: SKIP — ${why}\n`);
  if (STRICT) {
    process.stdout.write('doors: DOORS_STRICT=1, so a skip is a failure\n');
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

async function releasedOrder() {
  if (process.env.ORDER) return process.env.ORDER;
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.$queryRawUnsafe(
      `select o.id from "LabOrder" o where o.status = 'RELEASED' order by o."releasedAt" desc limit 1`,
    );
    return rows[0]?.id ?? null;
  } finally {
    await prisma.$disconnect();
  }
}

if (!(await reachable(BASE))) skip(`no app answering on ${BASE}`);
if (!hasPymupdf()) skip('python3 cannot import pymupdf, so the PDFs cannot be read back');

const order = await releasedOrder();
if (!order) skip('no released lab order in this database (seed it: node prisma/seed-lab.mjs)');

const dir = mkdtempSync(join(tmpdir(), 'doors-'));
const pdf = { lab: join(dir, 'lab.pdf'), doctor: join(dir, 'doctor.pdf') };
try {
  for (const door of ['lab', 'doctor']) {
    execFileSync('node', ['scripts/print-report.mjs'], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: { ...process.env, BASE, ORDER: order, OUT: pdf[door], AS: door },
    });
  }

  const words = execFileSync('python3', ['-c', `
import json, sys
import pymupdf
out = {}
for door in ('lab', 'doctor'):
    doc = pymupdf.open(sys.argv[1] if door == 'lab' else sys.argv[2])
    out[door] = {'pages': doc.page_count, 'text': '\\n'.join(p.get_text('text') for p in doc)}
print(json.dumps(out, ensure_ascii=False))
`, pdf.lab, pdf.doctor], { encoding: 'utf8' });
  const { lab, doctor } = JSON.parse(words);

  const faults = [];
  if (lab.pages !== doctor.pages) faults.push(`page count: lab ${lab.pages}, doctor ${doctor.pages}`);
  if (lab.text !== doctor.text) faults.push('extracted text differs');
  // an empty pair of PDFs would pass the comparison, so both must carry the report itself
  const reportNo = (lab.text.match(/رقم التقرير:?\s*(\d+)/) ?? [])[1];
  if (!reportNo) faults.push('the lab PDF does not carry a report number');
  if (reportNo && !doctor.text.includes(reportNo)) faults.push(`the doctor PDF does not carry report number ${reportNo}`);
  if (/لم تُفرج بعد/.test(lab.text)) faults.push('a released report is marked unreleased');

  if (faults.length) {
    process.stdout.write(`doors: FAIL on order ${order}\n`);
    for (const f of faults) process.stdout.write(`  - ${f}\n`);
    const a = lab.text.split('\n');
    const b = doctor.text.split('\n');
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i += 1) {
      if (a[i] !== b[i]) process.stdout.write(`  line ${i + 1}: lab «${a[i] ?? ''}» / doctor «${b[i] ?? ''}»\n`);
    }
    process.exit(1);
  }
  process.stdout.write(`doors: ok — order ${order}, ${lab.pages} page(s), ${lab.text.length} characters, identical through both doors\n`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
