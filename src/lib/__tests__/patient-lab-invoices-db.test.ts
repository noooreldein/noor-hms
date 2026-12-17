/**
 * What a lab patient owes.
 *
 * The clinic edition's patient invoice screen read the clinic's `Invoice` table, which a lab never
 * writes: a lab patient saw «لا توجد بيانات بعد» while their bill sat at the desk. These tests hold
 * the replacement to the same rules as the report: the scope is in the query, another patient's
 * invoice does not exist, and the figures are the desk's own arithmetic rather than a second opinion.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrder } from '../lab/orders';
import { recordPayment } from '../lab/billing';
import { patientLabInvoices, patientLabInvoice } from '../lab/patient-portal';

function databaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const line = readFileSync(resolve(process.cwd(), '.env'), 'utf8')
      .split('\n')
      .find(l => l.trim().startsWith('DATABASE_URL='));
    return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') : null;
  } catch {
    return null;
  }
}

const url = databaseUrl();
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
let ready = false;
const uniq = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
let clinicId = '';
let meId = '';
let minePatientId = '';
let otherPatientId = '';
let testId = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.patientUser.count();
  } catch {
    return;
  }
  ready = true;
  clinicId = (await prisma.clinic.create({ data: { name: `معمل الفواتير ${uniq}` } })).id;
  meId = (await prisma.patientUser.create({
    data: { email: `inv${uniq}@example.test`, passwordHash: 'x', name: 'مريض الفواتير', phone: '01000000095', emailVerifiedAt: new Date() },
  })).id;
  minePatientId = (await prisma.patient.create({
    data: { clinicId, patientUserId: meId, name: 'مريض الفواتير', phone: '01000000095', fileNo: 1 },
  })).id;
  otherPatientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض آخر', phone: '01000000096', fileNo: 2 },
  })).id;
  testId = (await prisma.labTest.create({
    data: {
      clinicId, code: `INV-${uniq}`, nameAr: 'تحليل للفاتورة', nameEn: 'Invoice test',
      section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'SERUM', priceMinor: 3000, unit: 'mg/dL',
    },
  })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('the patient\'s lab bills', () => {
  itDb('lists the patient\'s own bills and nothing else', async () => {
    const mine = await createOrder(clinicId, { patientId: minePatientId, testIds: [testId] });
    const other = await createOrder(clinicId, { patientId: otherPatientId, testIds: [testId] });

    const mineInvoice = (await prisma!.labInvoice.findUnique({ where: { orderId: mine.id } }))!;
    const otherInvoice = (await prisma!.labInvoice.findUnique({ where: { orderId: other.id } }))!;

    const rows = await patientLabInvoices(meId);
    expect(rows.map(r => r.number)).toContain(mineInvoice.number);
    expect(rows.map(r => r.number)).not.toContain(otherInvoice.number);

    // another patient's bill is not "forbidden": it does not exist for this login
    await expect(patientLabInvoice(meId, otherInvoice.id)).resolves.toBeNull();
  });

  itDb('shows what the desk billed, what was paid, and what is left', async () => {
    const order = await createOrder(clinicId, { patientId: minePatientId, testIds: [testId] });
    const invoice = (await prisma!.labInvoice.findUnique({ where: { orderId: order.id } }))!;

    const fresh = await patientLabInvoice(meId, invoice.id);
    expect(fresh!.totalMinor).toBe(3000);
    expect(fresh!.patientShareMinor).toBe(3000);
    expect(fresh!.balanceMinor).toBe(3000);
    expect(fresh!.payments).toHaveLength(0);
    expect(fresh!.order.lines[0].nameArSnapshot).toBe('تحليل للفاتورة');

    await recordPayment(clinicId, invoice.id, { amountMinor: 1000, method: 'CASH', receivedByName: 'هدى' });
    const partial = await patientLabInvoice(meId, invoice.id);
    expect(partial!.balanceMinor).toBe(2000);
    expect(partial!.payments[0].amountMinor).toBe(1000);

    await recordPayment(clinicId, invoice.id, { amountMinor: 2000, method: 'CARD', receivedByName: 'هدى' });
    const settled = await patientLabInvoice(meId, invoice.id);
    expect(settled!.balanceMinor).toBe(0);
    expect(settled!.status).toBe('PAID');

    const listed = (await patientLabInvoices(meId)).find(r => r.number === invoice.number)!;
    expect(listed.balanceMinor).toBe(0);
    expect(listed.status).toBe('PAID');
  });

  itDb('a voided bill is not owed and is not listed', async () => {
    const order = await createOrder(clinicId, { patientId: minePatientId, testIds: [testId] });
    const invoice = (await prisma!.labInvoice.findUnique({ where: { orderId: order.id } }))!;
    await prisma!.labInvoice.update({ where: { id: invoice.id }, data: { status: 'VOID', voidedAt: new Date() } });

    const rows = await patientLabInvoices(meId);
    expect(rows.map(r => r.number)).not.toContain(invoice.number);
    await expect(patientLabInvoice(meId, invoice.id)).resolves.toBeNull();
  });
});
