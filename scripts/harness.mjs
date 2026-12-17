#!/usr/bin/env node
/**
 * The harness: the whole money and pharmacy flow, over HTTP, against a running
 * server and a real database.
 *
 * The unit tests prove the arithmetic. This proves the parts that only break
 * when they are wired together: the cookie session, the tenant scope, the
 * counter under concurrent requests, the receipt PDF, the reports, and the
 * pagination envelope every screen reads.
 *
 *   DATABASE_URL=... AUTH_SECRET=... npm run start -- -p 3100
 *   HARNESS_BASE_URL=http://127.0.0.1:3100 node scripts/harness.mjs
 *
 * It registers the first clinic (the app allows exactly one activation), so run
 * it against a scratch database. Exit code 0 means every check passed.
 */
import { PrismaClient } from '@prisma/client';

const BASE = process.env.HARNESS_BASE_URL || 'http://127.0.0.1:3100';
const prisma = new PrismaClient();

let cookie = '';
const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

async function call(path, { method = 'GET', body, expect = 200, binary = false } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  if (binary) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, buf, type: res.headers.get('content-type') };
  }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (expect !== null && res.status !== expect) {
    throw new Error(`${method} ${path} -> ${res.status} (expected ${expect}): ${text.slice(0, 300)}`);
  }
  return { status: res.status, json, text };
}

const unique = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function main() {
  // the server has to be started with these same values; verify.sh does that
  const missing = ['CRON_SECRET', 'WA_META_APP_SECRET', 'WA_META_VERIFY_TOKEN'].filter(k => !process.env[k]);
  if (missing.length) {
    console.error(
      `The harness needs ${missing.join(', ')} — and the server must be running with the same values.\n` +
      'Use scripts/verify.sh, which sets them, or export them before starting both.',
    );
    process.exit(2);
  }

  console.log(`harness -> ${BASE}\n`);

  // ---- 0. the app answers and refuses without a session ----
  const anon = await call('/api/invoices', { expect: null });
  check('an unauthenticated list is refused', anon.status === 401, `status ${anon.status}`);

  // ---- 1. activate the clinic ----
  const email = `owner-${unique()}@harness.test`;
  const password = 'Harness12345';
  await call('/api/auth/register', {
    method: 'POST',
    body: { name: 'مالك الاختبار', email, password, clinicName: `عيادة الاختبار ${unique()}` },
  });
  check('clinic activated and session cookie set', cookie.startsWith('noor_session='));

  const me = await call('/api/dashboard');
  check('dashboard reads with the session', !!me.json?.kpis);

  // ---- 2. a doctor and a patient ----
  const doctor = (await call('/api/doctors', {
    method: 'POST',
    body: { name: 'د. سارة', specialty: 'باطنة', fee: '300', slotMinutes: 20 },
  })).json;
  check('doctor fee is stored in piastres', doctor.feeMinor === 30000, `feeMinor=${doctor.feeMinor}`);

  const patient = (await call('/api/patients', {
    method: 'POST',
    body: { name: 'مريض الاختبار', phone: '01000000007' },
  })).json;
  check('patient created', !!patient.id);

  // ---- 3. an invoice with a line, a discount and tax ----
  const invoice = (await call('/api/invoices', {
    method: 'POST',
    body: {
      patientId: patient.id,
      doctorId: doctor.id,
      lines: [
        { description: 'كشف', qty: 1, unitMinor: 30000 },
        { description: 'أشعة', qty: 2, unitMinor: 7500 },
      ],
      discountBp: 1000, // 10%
      taxBp: 1400,      // 14%
    },
  })).json;
  check('invoice number is sequential per clinic', /^INV-\d{4}-0001$/.test(invoice.number), invoice.number);
  check('subtotal is the sum of the lines', invoice.subtotalMinor === 45000, `${invoice.subtotalMinor}`);
  check('discount is taken before tax', invoice.discountMinor === 4500 && invoice.taxMinor === 5670,
    `discount=${invoice.discountMinor} tax=${invoice.taxMinor}`);
  check('the printed parts add up to the total',
    invoice.totalMinor === invoice.subtotalMinor - invoice.discountMinor + invoice.taxMinor,
    `total=${invoice.totalMinor}`);
  check('a new invoice starts unpaid', invoice.status === 'UNPAID' && invoice.paidMinor === 0);

  // ---- 4. Arabic-Indic digits are accepted and normalised ----
  const arabicInvoice = (await call('/api/invoices', {
    method: 'POST',
    body: { patientId: patient.id, lines: [{ description: 'كشف', qty: 1, price: '١٢٠٠٫٥٠' }] },
  })).json;
  check('an amount typed in Arabic-Indic digits is read as pounds', arabicInvoice.totalMinor === 120050,
    `${arabicInvoice.totalMinor}`);

  // ---- 5. cash needs an open drawer, so open one ----
  // The rule is the product's: cash is taken against a shift, not out of the air. The harness has to
  // behave like the desk and open the drawer before it takes money.
  const drawer = (await call('/api/cash/open', {
    method: 'POST',
    body: { openingFloatMinor: 0 },
  })).json;
  // the route answers { alreadyOpen, day, row } — the shift it opened is `row`
  check('the drawer opens for the shift', Boolean(drawer?.row?.id ?? drawer?.shift?.id ?? drawer?.id), JSON.stringify(drawer).slice(0, 80));

  // ---- 5. partial payment, then the rest ----
  const part = (await call(`/api/invoices/${invoice.id}/payments`, {
    method: 'POST',
    body: { amount: '200', method: 'CASH', tendered: '500' },
  })).json;
  check('a partial payment leaves the invoice PARTIAL', part.invoice.status === 'PARTIAL', part.invoice.status);
  check('the balance is exact', part.invoice.balanceMinor === invoice.totalMinor - 20000, `${part.invoice.balanceMinor}`);
  check('cash change is computed', part.payment.changeMinor === 30000, `${part.payment.changeMinor}`);
  check('a receipt number is issued', /^RCP-\d{4}-\d{4}$/.test(part.payment.receiptNumber), part.payment.receiptNumber);

  const over = await call(`/api/invoices/${invoice.id}/payments`, {
    method: 'POST', body: { amount: '9999', method: 'CASH' }, expect: null,
  });
  check('an overpayment is refused', over.status === 400, `status ${over.status}`);

  const rest = (await call(`/api/invoices/${invoice.id}/payments`, {
    method: 'POST',
    body: { amountMinor: invoice.totalMinor - 20000, method: 'CARD', reference: 'POS-7781' },
  })).json;
  check('the invoice is PAID once the balance is collected', rest.invoice.status === 'PAID', rest.invoice.status);

  const paidAgain = await call(`/api/invoices/${invoice.id}/payments`, {
    method: 'POST', body: { amount: '10', method: 'CASH' }, expect: null,
  });
  check('a paid invoice takes no more money', paidAgain.status === 400, `status ${paidAgain.status}`);

  // ---- 6. the printed documents ----
  const invoicePdf = await call(`/api/invoices/${invoice.id}/pdf`, { binary: true });
  check('the invoice prints as a PDF', invoicePdf.status === 200 && invoicePdf.buf.subarray(0, 4).toString() === '%PDF',
    `${invoicePdf.buf.length} bytes`);
  const receiptPdf = await call(`/api/payments/${part.payment.id}/receipt`, { binary: true });
  check('the receipt prints as a PDF', receiptPdf.status === 200 && receiptPdf.buf.subarray(0, 4).toString() === '%PDF',
    `${receiptPdf.buf.length} bytes`);

  // ---- 7. voiding a payment puts the money back ----
  const voided = (await call(`/api/payments/${rest.payment.id}`, {
    method: 'DELETE', body: { reason: 'اختبار الإلغاء' },
  })).json;
  check('voiding the last payment makes the invoice PARTIAL again',
    voided.invoice.status === 'PARTIAL' && voided.invoice.paidMinor === 20000,
    `${voided.invoice.status} paid=${voided.invoice.paidMinor}`);

  // ---- 8. reports are computed from payments ----
  const daily = (await call('/api/reports/daily')).json;
  check('the daily close counts only live payments', daily.totalMinor === 20000, `${daily.totalMinor}`);
  check('the daily close splits by method',
    daily.byMethod.length === 1 && daily.byMethod[0].method === 'CASH', JSON.stringify(daily.byMethod));

  const byDoctor = (await call('/api/reports/doctors')).json;
  const doctorRow = byDoctor.rows.find(r => r.doctorId === doctor.id);
  check('per-doctor collection is attributed to the doctor',
    doctorRow && doctorRow.collectedMinor === 20000, doctorRow ? `${doctorRow.collectedMinor}` : 'missing');

  const reports = (await call('/api/reports')).json;
  check('the dashboard revenue is the collected amount, not the invoiced amount',
    reports.collectedMinor === 20000 && reports.invoicedMinor > 20000,
    `collected=${reports.collectedMinor} invoiced=${reports.invoicedMinor}`);

  // ---- 9. the counter under concurrent creates ----
  const concurrent = await Promise.all(Array.from({ length: 8 }, (_, i) => call('/api/invoices', {
    method: 'POST',
    body: { patientId: patient.id, lines: [{ description: `بند ${i}`, qty: 1, unitMinor: 1000 + i }] },
  })));
  const numbers = concurrent.map(r => r.json.number);
  const sequences = numbers.map(n => Number(n.split('-')[2])).sort((a, b) => a - b);
  check('concurrent creates get unique numbers', new Set(numbers).size === 8, numbers.join(','));
  check('concurrent creates leave no gap in the sequence',
    sequences.every((n, i) => i === 0 || n === sequences[i - 1] + 1), sequences.join(','));

  // ---- 10. pagination on the list endpoint ----
  const page1 = (await call('/api/invoices?pageSize=2&page=1')).json;
  check('the list pages', page1.items.length === 2 && page1.total >= 10 && page1.hasMore === true,
    `items=${page1.items.length} total=${page1.total}`);

  // ---- 11. tenant isolation: a second clinic cannot read this one's invoice ----
  const otherClinic = await prisma.clinic.create({ data: { name: `عيادة تانية ${unique()}` } });
  const otherEmail = `other-${unique()}@harness.test`;
  const bcryptModule = await import('bcryptjs');
  const bcrypt = bcryptModule.default ?? bcryptModule;
  await prisma.user.create({
    data: {
      email: otherEmail, name: 'مالك تاني', role: 'OWNER', clinicId: otherClinic.id,
      passwordHash: bcrypt.hashSync(password, 10),
    },
  });
  const ownerCookie = cookie;
  cookie = '';
  await call('/api/auth/login', { method: 'POST', body: { email: otherEmail, password } });
  const foreign = await call(`/api/invoices/${invoice.id}`, { expect: null });
  check('another clinic cannot read the invoice', foreign.status === 404, `status ${foreign.status}`);
  const foreignPay = await call(`/api/invoices/${invoice.id}/payments`, {
    method: 'POST', body: { amount: '10', method: 'CASH' }, expect: null,
  });
  check('another clinic cannot pay the invoice', foreignPay.status === 404 || foreignPay.status === 400,
    `status ${foreignPay.status}`);
  const foreignList = (await call('/api/invoices')).json;
  check('another clinic sees none of the invoices', foreignList.items.length === 0, `${foreignList.items.length}`);
  cookie = ownerCookie;

  // ---- 12. the pharmacy shelf ----
  const isoIn = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const medName = `باراسيتامول ${unique()}`;
  const med = (await call('/api/medicines', {
    method: 'POST',
    body: { name: medName, category: 'مسكن', price: '15.00', stock: 10, minStock: 4, expiryDate: isoIn(45) },
  })).json;
  check('a new medicine opens with the count the desk typed', med.stock === 10, `stock=${med.stock}`);

  const opening = (await call(`/api/medicines/${med.id}/movements`)).json;
  check('the opening count has a movement behind it',
    opening.items.length === 1 && opening.items[0].delta === 10 && opening.items[0].balanceAfter === 10,
    opening.items.map(m => `${m.delta}->${m.balanceAfter}`).join(','));

  // the product's rule: a batch arrives with the expiry printed on the box, and the desk types it.
  // The harness is a desk here, so it types it too rather than asking the app to accept less.
  await call(`/api/medicines/${med.id}/stock`, {
    method: 'POST', body: { reason: 'PURCHASE', qty: 5, note: 'فاتورة مورد', expiryDate: '2028-01-31' },
  });
  const afterReceive = (await call(`/api/medicines/${med.id}/movements`)).json;
  check('receiving stock adds to the shelf', afterReceive.medicine.stock === 15, `stock=${afterReceive.medicine.stock}`);

  const stockPatch = await call(`/api/medicines/${med.id}`, {
    method: 'PATCH', body: { stock: 99 }, expect: null,
  });
  check('the shelf count cannot be overwritten by an edit', stockPatch.status === 400, `status ${stockPatch.status}`);

  const script = (await call('/api/prescriptions', {
    method: 'POST',
    body: {
      patientId: patient.id, doctorId: doctor.id, diagnosis: 'برد',
      medications: [{ name: medName, dose: '1×3', duration: '5 أيام' }],
    },
  })).json;

  const dispensed = (await call('/api/dispenses', {
    method: 'POST',
    body: { patientId: patient.id, doctorId: doctor.id, prescriptionId: script.id, lines: [{ medicineId: med.id, qty: 3 }] },
  })).json;
  check('a dispense prices itself from the shelf', dispensed.totalMinor === 4500, `total=${dispensed.totalMinor}`);

  const afterDispense = (await call(`/api/medicines/${med.id}/movements`)).json;
  check('a dispense takes the stock', afterDispense.medicine.stock === 12, `stock=${afterDispense.medicine.stock}`);
  check('the dispense is in the stock history',
    afterDispense.items.some(m => m.reason === 'DISPENSE' && m.delta === -3 && m.dispenseId === dispensed.id));

  const overDispense = await call('/api/dispenses', {
    method: 'POST',
    body: { patientId: patient.id, lines: [{ medicineId: med.id, qty: 999 }] },
    expect: null,
  });
  check('a dispense bigger than the shelf is refused', overDispense.status === 400, `status ${overDispense.status}`);
  const afterRefusal = (await call(`/api/medicines/${med.id}/movements`)).json;
  check('a refused dispense changes nothing', afterRefusal.medicine.stock === 12, `stock=${afterRefusal.medicine.stock}`);

  const ledger = (await call(`/api/dispenses?patientId=${patient.id}`)).json;
  const ledgerRow = ledger.items.find(d => d.id === dispensed.id);
  check('the dispense is linked to its prescription and patient',
    !!ledgerRow && ledgerRow.prescriptionId === script.id && ledgerRow.lines[0].qty === 3);

  const history = (await call(`/api/medicines/${med.id}/movements?pageSize=100`)).json;
  const running = history.items.slice().reverse().reduce((s, m) => s + m.delta, 0);
  check('the history adds up to the count on the shelf',
    running === history.medicine.stock, `${running} vs ${history.medicine.stock}`);

  await call(`/api/dispenses/${dispensed.id}/void`, { method: 'POST', body: { reason: 'المريض رجع الدواء' } });
  const afterVoid = (await call(`/api/medicines/${med.id}/movements`)).json;
  check('voiding a dispense puts the stock back', afterVoid.medicine.stock === 15, `stock=${afterVoid.medicine.stock}`);
  check('voiding writes a return movement', afterVoid.items.some(m => m.reason === 'RETURN' && m.delta === 3));
  const voidAgain = await call(`/api/dispenses/${dispensed.id}/void`, { method: 'POST', body: {}, expect: null });
  check('a dispense cannot be voided twice', voidAgain.status === 400, `status ${voidAgain.status}`);

  const deleteDispensed = await call(`/api/medicines/${med.id}`, { method: 'DELETE', expect: null });
  check('a medicine that was dispensed cannot be deleted', deleteDispensed.status === 400, `status ${deleteDispensed.status}`);

  // expiry windows
  const expired = (await call('/api/medicines', {
    method: 'POST',
    body: { name: `دواء منتهي ${unique()}`, price: '5.00', stock: 2, expiryDate: isoIn(-1) },
  })).json;
  const soon = (await call('/api/medicines', {
    method: 'POST',
    body: { name: `دواء قرب ${unique()}`, price: '5.00', stock: 2, expiryDate: isoIn(10) },
  })).json;
  const expiredList = (await call('/api/medicines?filter=expired')).json;
  const expiringList = (await call('/api/medicines?filter=expiring')).json;
  check('an expired batch shows in the expired filter', expiredList.items.some(m => m.id === expired.id));
  check('a batch expiring inside the window warns',
    expiringList.items.some(m => m.id === soon.id) && !expiringList.items.some(m => m.id === expired.id));

  const expiredDispense = await call('/api/dispenses', {
    method: 'POST', body: { patientId: patient.id, lines: [{ medicineId: expired.id, qty: 1 }] }, expect: null,
  });
  check('expired stock cannot be dispensed', expiredDispense.status === 400, `status ${expiredDispense.status}`);

  // another clinic's patient cannot be dispensed to
  const foreignPatient = await prisma.patient.create({
    data: { clinicId: otherClinic.id, name: 'مريض تاني', phone: '01000000099' },
  });
  const foreignDispense = await call('/api/dispenses', {
    method: 'POST', body: { patientId: foreignPatient.id, lines: [{ medicineId: med.id, qty: 1 }] }, expect: null,
  });
  check('another clinic cannot dispense to a patient it does not own',
    foreignDispense.status === 404, `status ${foreignDispense.status}`);

  // ---- 13. WhatsApp: the sender, the reminder job, and inbound routing ----
  const { createHmac } = await import('node:crypto');
  const phoneNumberId = `PNID-${unique()}`;
  const clinicRow = await prisma.clinic.findFirst({ where: { users: { some: { email } } } });
  await prisma.clinic.update({ where: { id: clinicRow.id }, data: { waPhoneNumberId: phoneNumberId, waPhone: '201000000000' } });

  const challenge = `challenge-${unique()}`;
  const badVerify = await fetch(`${BASE}/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=${challenge}`);
  check('the webhook refuses a wrong verify token', badVerify.status === 403, `status ${badVerify.status}`);
  const goodVerify = await fetch(`${BASE}/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${process.env.WA_META_VERIFY_TOKEN}&hub.challenge=${challenge}`);
  const echoed = await goodVerify.text();
  check('the webhook answers the subscription handshake', goodVerify.status === 200 && echoed === challenge, `${goodVerify.status} ${echoed}`);

  const inboundPayload = {
    entry: [{
      changes: [{
        value: {
          metadata: { phone_number_id: phoneNumberId },
          messages: [{ id: `wamid.${unique()}`, from: '201000000007', type: 'text', text: { body: 'عايز أغير الموعد' } }],
        },
      }],
    }],
  };
  const rawInbound = JSON.stringify(inboundPayload);
  const signature = 'sha256=' + createHmac('sha256', process.env.WA_META_APP_SECRET).update(rawInbound, 'utf8').digest('hex');
  const unsigned = await fetch(`${BASE}/api/whatsapp/webhook`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: rawInbound,
  });
  check('an unsigned webhook call is refused', unsigned.status === 401, `status ${unsigned.status}`);

  const signed = async (body) => fetch(`${BASE}/api/whatsapp/webhook`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-hub-signature-256': 'sha256=' + createHmac('sha256', process.env.WA_META_APP_SECRET).update(body, 'utf8').digest('hex'),
    },
    body,
  });
  const accepted = await signed(rawInbound);
  check('a signed webhook call is accepted', accepted.status === 200, `status ${accepted.status}`);
  const messageId = inboundPayload.entry[0].changes[0].value.messages[0].id;
  const stored = await prisma.whatsAppInbound.findUnique({ where: { providerMessageId: messageId } });
  check('the inbound message is stored against the right clinic', !!stored && stored.clinicId === clinicRow.id);
  check('the inbound message is routed to the patient who owns the number',
    !!stored && stored.patientId === patient.id, `patientId=${stored?.patientId}`);

  await signed(rawInbound); // the provider retries the same delivery
  const duplicateCount = await prisma.whatsAppInbound.count({ where: { providerMessageId: messageId } });
  check('a retried webhook delivery is not stored twice', duplicateCount === 1, `${duplicateCount} rows`);

  // ---- 13b. the settings screen's view of the link, and honest failures ----
  const waStatus = (await call('/api/admin/whatsapp/status')).json;
  check('the settings screen knows which sender the clinic uses',
    waStatus.provider === 'NONE' && waStatus.demoMode === true,
    JSON.stringify({ provider: waStatus.provider, demoMode: waStatus.demoMode }));

  const badPhone = await call('/api/admin/whatsapp/link', {
    method: 'POST', body: { phone: '123' }, expect: null,
  });
  check('linking a number that is not an Egyptian mobile is refused', badPhone.status === 400, `status ${badPhone.status}`);

  const metaChoice = await call('/api/admin/whatsapp/provider', {
    method: 'PATCH', body: { provider: 'META', phoneNumberId: `PNID2-${unique()}` },
  });
  check('a clinic can choose Meta with its own number id', metaChoice.json?.provider === 'META');

  const failedSend = await call('/api/admin/whatsapp/test', { method: 'POST', body: {}, expect: null });
  check('a send that cannot work fails loudly instead of pretending',
    failedSend.status === 200 && failedSend.json?.status === 'FAILED' && !!failedSend.json?.error,
    JSON.stringify(failedSend.json));

  await call('/api/admin/whatsapp/provider', { method: 'PATCH', body: { provider: 'NONE' } });
  const backToDry = (await call('/api/admin/whatsapp/status')).json;
  check('switching back to recording leaves the clinic working',
    backToDry.provider === 'NONE' && backToDry.demoMode === true);

  const cronNoAuth = await fetch(`${BASE}/api/cron/reminders`);
  check('the reminder job refuses to run without its secret', cronNoAuth.status === 401, `status ${cronNoAuth.status}`);

  const dueAt = new Date(Date.now() + 24 * 3_600_000);
  const dueAppointment = await prisma.appointment.create({
    data: {
      clinicId: clinicRow.id, doctorId: doctor.id, patientId: patient.id,
      date: dueAt, endsAt: new Date(dueAt.getTime() + 20 * 60_000), status: 'SCHEDULED',
    },
  });
  const cronRun = await fetch(`${BASE}/api/cron/reminders?clinicId=${clinicRow.id}`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  const cronBody = await cronRun.json();
  check('the reminder job sends in dry-run without Meta credentials',
    cronRun.status === 200 && cronBody.dryRun === 1 && cronBody.failed === 0, JSON.stringify(cronBody));
  const reminded = await prisma.appointment.findUnique({ where: { id: dueAppointment.id } });
  check('the reminded visit is stamped', !!reminded?.reminderSentAt);
  const secondRun = await (await fetch(`${BASE}/api/cron/reminders?clinicId=${clinicRow.id}`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  })).json();
  check('running the job again sends nothing', secondRun.considered === 0, JSON.stringify(secondRun));

  // ---- 14. pagination on the lists the clinic actually uses ----
  const firstPage = (await call('/api/invoices?page=1&pageSize=2')).json;
  check('a list pages and reports a total',
    firstPage.items.length === 2 && firstPage.pageSize === 2 && firstPage.total > 2 && firstPage.hasMore === true,
    JSON.stringify({ n: firstPage.items?.length, total: firstPage.total, hasMore: firstPage.hasMore }));
  const secondPage = (await call('/api/invoices?page=2&pageSize=2')).json;
  check('the second page is a different row',
    secondPage.items.length === 2 && secondPage.items[0].id !== firstPage.items[0].id);
  const capped = (await call('/api/invoices?pageSize=100000')).json;
  check('a huge pageSize is capped, not obeyed', capped.pageSize === 200, `pageSize=${capped.pageSize}`);
  const invoicePage = (await call('/api/invoices?page=1&pageSize=2')).json;
  check('the invoice list pages and keeps its summary over the whole filter',
    invoicePage.items.length <= 2 && typeof invoicePage.total === 'number' && typeof invoicePage.summary?.invoicedMinor === 'number',
    JSON.stringify({ n: invoicePage.items?.length, total: invoicePage.total }));

  // ---- 15. tenant isolation: a second clinic's session sees none of this one ----
  const bcryptLib = (await import("bcryptjs")).default;
  const xOtherEmail = `owner-${unique()}@harness.local`;
  await prisma.user.create({
    data: {
      email: xOtherEmail, name: 'مالك العيادة التانية',
      passwordHash: await bcryptLib.hash("harness-other-pass", 10),
      role: 'OWNER', clinicId: otherClinic.id,
    },
  });
  const xCookieFirst = cookie;
  cookie = '';
  await call('/api/auth/login', { method: 'POST', body: { email: xOtherEmail, password: 'harness-other-pass' } });

  const xProbes = [
    ['GET', `/api/patients/${patient.id}`, null, 'read a patient'],
    ['PATCH', `/api/patients/${patient.id}`, { name: 'اتعدل من عيادة تانية' }, 'edit a patient'],
    ['DELETE', `/api/patients/${patient.id}`, null, 'delete a patient'],
    ['GET', `/api/invoices/${invoice.id}`, null, 'read an invoice'],
    ['POST', `/api/invoices/${invoice.id}/payments`, { amount: '10' }, 'take a payment on an invoice'],
    ['GET', `/api/invoices/${invoice.id}/pdf`, null, 'download an invoice PDF'],
    ['GET', `/api/dispenses/${dispensed.id}`, null, 'read a dispense'],
    ['POST', '/api/dispenses', { patientId: patient.id, lines: [{ medicineId: med.id, qty: 1 }] }, 'dispense to a patient'],
    ['POST', '/api/prescriptions', { patientId: patient.id, doctorId: doctor.id, diagnosis: 'x' }, 'write a prescription'],
    ['GET', `/api/patients/${patient.id}/visits`, null, 'read visit notes'],
    ['GET', `/api/patients/${patient.id}/vitals`, null, 'read vitals'],
    ['GET', `/api/medicines/${med.id}/movements`, null, 'read stock movements'],
  ];
  for (const [method, path, body, what] of xProbes) {
    const res = await call(path, { method, body, expect: null });
    check(`another clinic cannot ${what}`, res.status === 404 || res.status === 403 || res.status === 400,
      `${method} ${path.split('?')[0]} -> ${res.status}`);
  }

  const xLists = {
    patients: (await call('/api/patients')).json,
    appointments: (await call('/api/appointments')).json,
    invoices: (await call('/api/invoices')).json,
    prescriptions: (await call('/api/prescriptions')).json,
    medicines: (await call('/api/medicines')).json,
    doctors: (await call('/api/doctors')).json,
    dispenses: (await call('/api/dispenses')).json,
  };
  // this clinic owns exactly one patient of its own (created above as the
  // foreign patient) and nothing else that belongs to the first clinic
  const xLeaking = Object.entries(xLists)
    .filter(([name, body]) => {
      const total = body?.total ?? body?.items?.length ?? -1;
      return name === 'patients' ? total !== 1 : total !== 0;
    })
    .map(([name]) => name);
  check('every list shows only what this clinic owns', xLeaking.length === 0, xLeaking.join(', '));
  check('the other clinic sees only its own patient',
    xLists.patients.items.length === 1 && xLists.patients.items[0].id === foreignPatient.id,
    xLists.patients.items.map(p => p.id).join(','));

  const xReports = await call('/api/reports?from=2020-01-01&to=2030-01-01', { expect: null });
  check('reports do not carry the other clinic money',
    xReports.status === 200 && (xReports.json?.collectedMinor ?? 0) === 0,
    `collectedMinor=${xReports.json?.collectedMinor}`);

  cookie = xCookieFirst;
  const xPatient = (await call(`/api/patients/${patient.id}`)).json;
  const xName = xPatient.patient?.name ?? xPatient.name;
  check('the first clinic data is untouched after the attempts',
    xName === patient.name, `name=${xName}`);

  // ---- 16. hardening: health, headers, no-store ----
  const health = await call('/api/health');
  check('health answers 200 with the database up',
    health.status === 200 && health.json.database === 'up' && health.json.status === 'ok',
    JSON.stringify(health.json).slice(0, 120));

  const pageRes = await fetch(`${BASE}/`);
  const h = pageRes.headers;
  check('the app refuses to be framed', h.get('x-frame-options') === 'DENY', String(h.get('x-frame-options')));
  check('the app sends a content security policy', /default-src 'self'/.test(h.get('content-security-policy') || ''));
  check('the app sets no-sniff and a referrer policy',
    h.get('x-content-type-options') === 'nosniff' && h.get('referrer-policy') === 'strict-origin-when-cross-origin');
  check('resources are same-origin only',
    h.get('cross-origin-resource-policy') === 'same-origin' && h.get('x-permitted-cross-domain-policies') === 'none',
    `${h.get('cross-origin-resource-policy')} / ${h.get('x-permitted-cross-domain-policies')}`);
  check('the server name is not advertised', !h.get('x-powered-by'));

  const apiHeaders = (await fetch(`${BASE}/api/health`)).headers;
  check('API answers are marked no-store',
    /no-store/.test(apiHeaders.get('cache-control') || ''), String(apiHeaders.get('cache-control')));

  // ---- summary ----
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log('\nfailed:');
    failed.forEach(f => console.log(` - ${f.name} ${f.detail}`));
    process.exitCode = 1;
  }
}

main()
  .catch(error => {
    console.error('\nharness stopped:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => { await prisma.$disconnect(); });
