#!/usr/bin/env node
/**
 * The number the desk sees is the number the paper says.
 *
 * Money in this system is integer piastres everywhere — the columns are Int, and the formatter is one
 * function. That is a claim about the schema and about one file; it is not yet a claim about the paths a
 * number travels: the order's total, the invoice's total, the report's payload, and the receipt the
 * patient walks away with. This reads all of them for one released order and fails if any two disagree,
 * if anything is not an integer, or if the shares stop adding up.
 *
 *   DOORS_BASE_URL=http://127.0.0.1:3100 DATABASE_URL=… node scripts/check-money.mjs
 *
 * Needs a running app and the lab seed; without them it says SKIP and exits 0, and DOORS_STRICT=1 makes
 * that a failure — which is how verify.sh runs it.
 */
const BASE = process.env.DOORS_BASE_URL || process.env.BASE || 'http://127.0.0.1:3322';
const STRICT = process.env.DOORS_STRICT === '1';
const PASSWORD = process.env.DOORS_PASSWORD || 'lab-demo-2026';
const MANAGER = process.env.MANAGER || 'manager@nilelab.eg';

function skip(why) {
  process.stdout.write(`money: SKIP — ${why}\n`);
  if (STRICT) {
    process.stdout.write('money: DOORS_STRICT=1, so a skip is a failure\n');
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

if (!(await reachable(BASE))) skip(`no app answering on ${BASE}`);
if (!process.env.DATABASE_URL) skip('DATABASE_URL is not set, so the fixtures cannot be found');

const { PrismaClient } = await import('@prisma/client');
const prisma = new PrismaClient();
const faults = [];
const check = (name, ok, detail = '') => {
  if (!ok) faults.push(`${name}${detail ? ` — ${detail}` : ''}`);
  process.stdout.write(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}\n`);
};

try {
  const rows = await prisma.$queryRawUnsafe(
    `select o.id as order_id, o."totalMinor" as order_total,
            i.id as invoice_id, i."subtotalMinor", i."taxMinor", i."discountMinor", i."totalMinor" as invoice_total,
            i."patientShareMinor", i."payerShareMinor",
            (select p.id from "LabPayment" p where p."invoiceId" = i.id order by p."receivedAt" desc limit 1) as payment_id
     from "LabOrder" o join "LabInvoice" i on i."orderId" = o.id
     where o.status = 'RELEASED'
     order by o."releasedAt" desc limit 1`,
  );
  const row = rows[0];
  if (!row) skip('no released order with an invoice in this database (seed it: node prisma/seed-lab.mjs)');

  const cookie = await signIn('/api/auth/login', MANAGER);
  if (!cookie) skip(`could not sign in as ${MANAGER}`);

  const report = await (await fetch(`${BASE}/api/lab/reports/${row.order_id}`, { headers: { cookie } })).json();
  const invoice = await (await fetch(`${BASE}/api/lab/invoices/${row.invoice_id}`, { headers: { cookie } })).json();
  const receipt = row.payment_id
    ? await (await fetch(`${BASE}/api/lab/receipts/${row.payment_id}`, { headers: { cookie } })).json()
    : null;

  const numbers = {
    'order (db)': row.order_total,
    'invoice subtotal (db)': row.subtotalMinor,
    'invoice tax (db)': row.taxMinor,
    'invoice discount (db)': row.discountMinor,
    'invoice total (db)': row.invoice_total,
    'patient share (db)': row.patientShareMinor,
    'payer share (db)': row.payerShareMinor,
    'report payload': report?.order?.totalMinor,
    'invoice api': invoice?.invoice?.totalMinor ?? invoice?.totalMinor,
    'receipt invoice total': receipt?.receipt?.invoice?.totalMinor,
  };
  for (const [name, value] of Object.entries(numbers)) {
    if (value === undefined) continue;
    process.stdout.write(`    ${name.padEnd(24)} ${value}\n`);
  }

  // 1. integer piastres, everywhere
  for (const [name, value] of Object.entries(numbers)) {
    if (value === undefined || value === null) continue;
    check(`${name} is whole piastres`, Number.isInteger(value) && Number.isFinite(value), `${value}`);
  }

  // 2. one total, not four
  const same = [numbers['report payload'], numbers['invoice api'], numbers['receipt invoice total']]
    .filter(v => v !== undefined && v !== null);
  check('the report, the invoice and the receipt carry the order\'s total',
    same.every(v => v === numbers['order (db)']),
    `order ${numbers['order (db)']}, others ${same.join(', ')}`);

  // 3. the arithmetic on the bill holds
  check('subtotal less discount plus tax is the total',
    numbers['invoice subtotal (db)'] - numbers['invoice discount (db)'] + numbers['invoice tax (db)'] === numbers['invoice total (db)'],
    `${numbers['invoice subtotal (db)']} - ${numbers['invoice discount (db)']} + ${numbers['invoice tax (db)']} = ${numbers['invoice total (db)']}`);
  check('the shares add up to the total',
    numbers['patient share (db)'] + numbers['payer share (db)'] === numbers['invoice total (db)'],
    `${numbers['patient share (db)']} + ${numbers['payer share (db)']} = ${numbers['invoice total (db)']}`);
} finally {
  await prisma.$disconnect();
}

if (faults.length) {
  process.stdout.write(`money: FAIL — ${faults.length} assertion(s)\n`);
  for (const f of faults) process.stdout.write(`  - ${f}\n`);
  process.exit(1);
}
process.stdout.write('money: ok — one total in whole piastres, from the order to the paper\n');
