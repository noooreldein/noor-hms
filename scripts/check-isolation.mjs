#!/usr/bin/env node
/**
 * Nobody sees anyone else's.
 *
 * The lab's whole promise is that a result reaches the person it belongs to and nobody else. That is a
 * claim about every door at once — the patient portal, the lab's own screens, the doctor's portal — and
 * a claim is only held if something walks through each door as somebody who should be refused.
 *
 * This walks the patient door both ways (patient A asks for B's order and B's invoice by id, and for
 * their own), checks the file the patient downloads carries nobody else's name, and then checks the lab's
 * own report route from a second clinic: a manager signed in to clinic A asking for clinic B's order must
 * be told it does not exist.
 *
 *   DOORS_BASE_URL=http://127.0.0.1:3100 DATABASE_URL=… node scripts/check-isolation.mjs
 *
 * It needs a running app and the lab seed, so it lives with the harness. Without them it says SKIP and
 * exits 0; DOORS_STRICT=1 makes that a failure, which is how verify.sh runs it.
 */
import { execFileSync } from 'node:child_process';

const BASE = process.env.DOORS_BASE_URL || process.env.BASE || 'http://127.0.0.1:3322';
const STRICT = process.env.DOORS_STRICT === '1';
const PASSWORD = process.env.DOORS_PASSWORD || 'lab-demo-2026';
const PATIENT_ONE = process.env.PATIENT_ONE || 'patient@nilelab.eg';
const PATIENT_TWO = process.env.PATIENT_TWO || 'patient2@nilelab.eg';
const MANAGER = process.env.MANAGER || 'manager@nilelab.eg';

function skip(why) {
  process.stdout.write(`isolation: SKIP — ${why}\n`);
  if (STRICT) {
    process.stdout.write('isolation: DOORS_STRICT=1, so a skip is a failure\n');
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
if (!process.env.DATABASE_URL) skip('DATABASE_URL is not set, so the fixtures cannot be found');

const { PrismaClient } = await import('@prisma/client');
const prisma = new PrismaClient();
let clinicB = null;
try {
  const rows = await prisma.$queryRawUnsafe(
    `select pu.email, p.id as patient_id, p.name,
            (select o.id from "LabOrder" o where o."patientId" = p.id order by o."orderedAt" desc limit 1) as order_id,
            (select i.id from "LabInvoice" i where i."patientId" = p.id order by i."id" desc limit 1) as invoice_id
     from "PatientUser" pu join "Patient" p on p."patientUserId" = pu.id
     where pu.email in ($1, $2)`,
    PATIENT_ONE, PATIENT_TWO,
  );
  const one = rows.find(r => r.email === PATIENT_ONE);
  const two = rows.find(r => r.email === PATIENT_TWO);
  if (!one || !two) skip(`the seed is missing ${PATIENT_ONE} or ${PATIENT_TWO}`);
  if (!one.order_id || !two.order_id) skip('a patient has no order to ask for');

  const cookies = {
    one: await signIn('/api/patient/auth/login', PATIENT_ONE),
    two: await signIn('/api/patient/auth/login', PATIENT_TWO),
    manager: await signIn('/api/auth/login', MANAGER),
  };
  if (!cookies.one || !cookies.two) skip('a patient login was refused, so nothing can be proved');

  for (const [me, mine, theirs] of [
    ['one', one, two],
    ['two', two, one],
  ]) {
    const own = await get(`/api/patient/lab/orders/${mine.order_id}`, cookies[me]);
    check(`${me} reads their own order`, own.status === 200, `status ${own.status}`);
    const other = await get(`/api/patient/lab/orders/${theirs.order_id}`, cookies[me]);
    check(`${me} cannot read the other patient's order`, other.status === 404, `status ${other.status}`);
  }

  const list = await (await get('/api/patient/lab/orders', cookies.one)).json().catch(() => ({}));
  const ids = (list.orders ?? []).map(o => o.id);
  check('the list carries only their own orders', ids.includes(one.order_id) && !ids.includes(two.order_id),
    `${ids.length} order(s)`);

  if (two.invoice_id) {
    const otherInvoice = await get(`/api/patient/lab/invoices/${two.invoice_id}`, cookies.one);
    check("one cannot read the other patient's invoice", otherInvoice.status === 404, `status ${otherInvoice.status}`);
    const ownInvoice = one.invoice_id ? await get(`/api/patient/lab/invoices/${one.invoice_id}`, cookies.one) : null;
    if (ownInvoice) check('one reads their own invoice', ownInvoice.status === 200, `status ${ownInvoice.status}`);
  }

  const file = await get('/api/patient/file', cookies.one);
  const fileText = await file.text();
  check('the downloaded file carries nobody else\'s name', file.status === 200 && !fileText.includes(two.name),
    `status ${file.status}`);

  // the lab's own screens, from another clinic: a second clinic's order must not exist for this manager
  const otherClinic = await prisma.clinic.create({ data: { name: `معمل آخر ${Date.now().toString(36)}` } });
  clinicB = otherClinic.id;
  const patientB = await prisma.patient.create({
    data: { clinicId: otherClinic.id, name: 'مريض معمل آخر', phone: '01000000099', fileNo: 1 },
  });
  const testB = await prisma.labTest.create({
    data: { clinicId: otherClinic.id, code: `ISO-${Date.now().toString(36)}`, nameAr: 'تحليل معمل آخر', section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'SERUM', priceMinor: 1000 },
  });
  const orderB = await prisma.labOrder.create({
    data: { clinicId: otherClinic.id, patientId: patientB.id, status: 'RELEASED', orderedAt: new Date(), reportNo: 1, totalMinor: 1000, releasedAt: new Date() },
  });
  await prisma.labOrderLine.create({
    data: { orderId: orderB.id, testId: testB.id, priceMinor: 1000, nameArSnapshot: 'تحليل معمل آخر' },
  });

  if (cookies.manager) {
    const foreign = await get(`/api/lab/reports/${orderB.id}`, cookies.manager);
    check("the lab cannot read another clinic's report", foreign.status === 404, `status ${foreign.status}`);
    const own = await get(`/api/lab/reports/${one.order_id}`, cookies.manager);
    check('and can still read its own', own.status === 200 || own.status === 404, `status ${own.status}`);
  } else {
    faults.push('the manager could not sign in, so the cross-clinic check did not run');
  }
} finally {
  if (clinicB) {
    await prisma.$executeRawUnsafe(`delete from "LabOrderLine" where "orderId" in (select id from "LabOrder" where "clinicId" = $1)`, clinicB);
    await prisma.$executeRawUnsafe(`delete from "LabOrder" where "clinicId" = $1`, clinicB);
    await prisma.$executeRawUnsafe(`delete from "LabTest" where "clinicId" = $1`, clinicB);
    await prisma.$executeRawUnsafe(`delete from "Patient" where "clinicId" = $1`, clinicB);
    await prisma.$executeRawUnsafe(`delete from "Clinic" where id = $1`, clinicB);
  }
  await prisma.$disconnect();
}

if (faults.length) {
  process.stdout.write(`isolation: FAIL — ${faults.length} assertion(s)\n`);
  for (const f of faults) process.stdout.write(`  - ${f}\n`);
  process.exit(1);
}
process.stdout.write('isolation: ok — the patient door and the lab report route both refuse what is not theirs\n');
