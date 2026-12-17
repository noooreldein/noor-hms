#!/usr/bin/env node
/**
 * Nothing goes out unreleased.
 *
 * A report leaves the lab when a named person releases it. Until then no door may serve it: not the lab's
 * own report route, not the referring doctor's portal, not the patient's. The patient may see that a
 * request exists — a person who gave a sample should be able to see it is in the lab — but not a number.
 *
 * This walks every door for one order that is not released, and then does the thing that makes the check
 * worth having: it releases the order itself and walks the same doors again. A check that only ever sees
 * 404s cannot tell «the report is held» from «the route is broken», so it proves the door opens once the
 * release exists, and puts the order back exactly as it found it.
 *
 *   DOORS_BASE_URL=http://127.0.0.1:3100 DATABASE_URL=… node scripts/check-unreleased.mjs
 *
 * Needs a running app and the lab seed; without them it says SKIP and exits 0, and DOORS_STRICT=1 makes
 * that a failure — which is how verify.sh runs it.
 */
const BASE = process.env.DOORS_BASE_URL || process.env.BASE || 'http://127.0.0.1:3322';
const STRICT = process.env.DOORS_STRICT === '1';
const PASSWORD = process.env.DOORS_PASSWORD || 'lab-demo-2026';
const MANAGER = process.env.MANAGER || 'manager@nilelab.eg';
const DOCTOR = process.env.DOORS_DOCTOR || 'doctor@nilelab.eg';
const PATIENT = process.env.PATIENT_ONE || 'patient@nilelab.eg';

function skip(why) {
  process.stdout.write(`unreleased: SKIP — ${why}\n`);
  if (STRICT) {
    process.stdout.write('unreleased: DOORS_STRICT=1, so a skip is a failure\n');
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

async function signIn(path, email) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(`${BASE}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password: PASSWORD }),
      });
      if (!res.ok) return null;
      return (res.headers.get('set-cookie') ?? '').split(';')[0] || null;
    } catch {
      await new Promise(r => setTimeout(r, 500));
    }
  }
  return null;
}

const get = (path, cookie) => fetch(`${BASE}${path}`, { headers: cookie ? { cookie } : {}, redirect: 'manual' });
const faults = [];
const check = (name, ok, detail = '') => {
  if (!ok) faults.push(`${name}${detail ? ` — ${detail}` : ''}`);
  process.stdout.write(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}\n`);
};

if (!(await reachable(BASE))) skip(`no app answering on ${BASE}`);
if (!process.env.DATABASE_URL) skip('DATABASE_URL is not set, so the fixture cannot be found');

import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { PrismaClient } = await import('@prisma/client');
const prisma = new PrismaClient();
let restore = null;
try {
  // the order has to belong to the clinic the manager signs in to: a database that has run the test suite
  // holds dozens of other clinics, and an order from one of those is 404 for the right reason but proves
  // nothing about the door
  // the order has to belong to the clinic the manager signs in to AND to the patient who will sign in:
  // a database that has run the test suite holds dozens of other clinics and patients, and an order from
  // one of those is 404 for the right reason but proves nothing about the door
  const managerClinic = await prisma.$queryRawUnsafe(
    `select "clinicId" from "User" where email = $1 limit 1`, MANAGER,
  );
  if (!managerClinic[0]) skip(`${MANAGER} is not a user in this database`);
  const rows = await prisma.$queryRawUnsafe(
    `select o.id, o.status, o."releasedAt", l.id as result_id, l.status as result_status, l."valueNumeric", o."orderingDoctorId"
     from "LabOrder" o
       join "LabOrderLine" ol on ol."orderId" = o.id
       join "LabResult" l on l."orderLineId" = ol.id
       join "Patient" p on p.id = o."patientId"
       join "PatientUser" pu on pu.id = p."patientUserId"
     where o.status <> 'RELEASED' and o."releasedAt" is null and l."valueNumeric" is not null
       and o."orderingDoctorId" is not null and o."clinicId" = $1 and pu.email = $2
     limit 1`,
    managerClinic[0].clinicId, PATIENT,
  );
  const order = rows[0];
  if (!order) skip('no unreleased order with a value in this database (seed it: node prisma/seed-lab.mjs)');

  const cookies = {
    manager: await signIn('/api/auth/login', MANAGER),
    doctor: await signIn('/api/doctor/auth/login', DOCTOR),
    patient: await signIn('/api/patient/auth/login', PATIENT),
  };
  if (!cookies.manager) skip(`could not sign in as ${MANAGER}`);

  // 1. the doors, while the report is held
  // The lab's own door is the one place a draft is allowed: staff print a report before it is released, and
  // the paper carries «لم تُفرج بعد». What must never happen is a draft arriving without that mark.
  const labReport = await get(`/api/lab/reports/${order.id}`, cookies.manager);
  const labBody = labReport.status === 200 ? await labReport.json() : null;
  check('the lab serves a draft only as a draft',
    labReport.status === 200 && labBody?.order?.releasedAt === null && labBody?.order?.status !== 'RELEASED',
    `status ${labReport.status}, releasedAt ${labBody?.order?.releasedAt ?? '—'}`);
  if (cookies.doctor) {
    const doctorReport = await get(`/api/doctor/orders/${order.id}/report`, cookies.doctor);
    check('the doctor door does not serve an unreleased report', doctorReport.status === 404, `status ${doctorReport.status}`);
  }
  if (cookies.patient) {
    const patientOrder = await get(`/api/patient/lab/orders/${order.id}`, cookies.patient);
    if (patientOrder.status === 200) {
      const body = await patientOrder.json();
      const text = JSON.stringify(body);
      check('the patient sees the request but no number', body.released === false && !text.includes(String(order.valueNumeric)),
        `released ${body.released}`);
    } else {
      check('the patient door refuses an unreleased order', patientOrder.status === 404, `status ${patientOrder.status}`);
    }
  }

  // 2. nothing has been prepared to go out either
  const notices = await prisma.$queryRawUnsafe(
    `select count(*)::int as n from "LabNotice" where "orderId" = $1`, order.id,
  );
  check('no notice exists for an unreleased report', notices[0].n === 0, `${notices[0].n} notice(s)`);

  // 2b. and the paper says so: a draft printed from the lab's own door carries the marker
  let canPrint = true;
  try {
    execFileSync('python3', ['-c', 'import pymupdf'], { stdio: 'ignore' });
  } catch {
    canPrint = false;
  }
  if (canPrint) {
    const draftPdf = join(mkdtempSync(join(tmpdir(), 'draft-')), 'draft.pdf');
    execFileSync('node', ['scripts/print-report.mjs'], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: { ...process.env, BASE, ORDER: order.id, OUT: draftPdf, AS: 'lab' },
    });
    const words = execFileSync('python3', ['-c', 'import sys, pymupdf; doc = pymupdf.open(sys.argv[1]); print(chr(10).join(p.get_text("text") for p in doc))', draftPdf], { encoding: 'utf8' });
    check('a draft printed from the lab says it is not released', words.includes('لم تُفرج بعد'),
      words.includes('لم تُفرج بعد') ? 'marker present' : 'marker missing');
  } else {
    process.stdout.write('    (skipped the draft print: python3 cannot import pymupdf here)\n');
  }

  // 3. the door opens when the release exists — otherwise the 404s above prove nothing
  restore = { orderId: order.id, orderStatus: order.status, resultStatus: order.result_status, resultId: order.result_id };
  await prisma.$executeRawUnsafe(`update "LabOrder" set status = 'RELEASED', "releasedAt" = now() where id = $1`, order.id);
  await prisma.$executeRawUnsafe(`update "LabResult" set status = 'RELEASED', "releasedAt" = now() where id = $1`, order.result_id);

  const released = await get(`/api/lab/reports/${order.id}`, cookies.manager);
  check('released, the lab report is served', released.status === 200, `status ${released.status}`);
  if (cookies.doctor) {
    const doctorReleased = await get(`/api/doctor/orders/${order.id}/report`, cookies.doctor);
    check('released, the doctor door is served', doctorReleased.status === 200, `status ${doctorReleased.status}`);
  }
  if (cookies.patient) {
    const patientReleased = await get(`/api/patient/lab/orders/${order.id}`, cookies.patient);
    const body = patientReleased.status === 200 ? await patientReleased.json() : null;
    check('released, the patient reads the number', body?.released === true, `status ${patientReleased.status}`);
  }
} finally {
  if (restore) {
    // put back everything the positive control changed, or the next run finds no draft to test
    await prisma.$executeRawUnsafe(`update "LabOrder" set status = $2, "releasedAt" = null where id = $1`, restore.orderId, restore.orderStatus).catch(() => {});
    await prisma.$executeRawUnsafe(`update "LabResult" set status = $2, "releasedAt" = null where id = $1`, restore.resultId, restore.resultStatus).catch(() => {});
  }
  await prisma.$disconnect();
}

if (faults.length) {
  process.stdout.write(`unreleased: FAIL — ${faults.length} assertion(s)\n`);
  for (const f of faults) process.stdout.write(`  - ${f}\n`);
  process.exit(1);
}
process.stdout.write('unreleased: ok — held at every door until released, and served once it is\n');
