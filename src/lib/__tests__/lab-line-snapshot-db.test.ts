/**
 * A rename does not rewrite history.
 *
 * The line carries the test as it was called when the order was placed, so a lab that
 * renames a test — or changes its unit — does not change a report that was already printed.
 * Same class of bug as a range changing under a released result.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrder } from '../lab/orders';
import { changeTest } from '../lab/catalogue';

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
let patientId = '';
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
    await prisma.labOrderLine.count();
  } catch {
    return;
  }
  ready = true;
  clinicId = (await prisma.clinic.create({ data: { name: `معمل اللقطة ${uniq}` } })).id;
  patientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض اللقطة', phone: '01000000031', gender: 'ذكر', birthDate: new Date('1988-08-08') },
  })).id;
  testId = (await prisma.labTest.create({
    data: {
      clinicId, code: `SNAP-${uniq}`, nameAr: 'الاسم وقت الطلب', nameEn: 'Name at order',
      section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'SERUM', priceMinor: 4500,
      unit: 'mg/dL',
    },
  })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('an order line', () => {
  itDb('carries the test name it was ordered under, and keeps it when the test is renamed', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [testId] });
    const line = await prisma!.labOrderLine.findUnique({ where: { id: order.lines[0].id } });
    expect(line?.nameArSnapshot).toBe('الاسم وقت الطلب');
    expect(line?.nameEnSnapshot).toBe('Name at order');

    // the lab renames the test through the catalogue
    expect((await changeTest({ clinicId, testId, field: 'nameAr', value: 'اسم جديد تماماً', changedById: 'manager-1' })).ok).toBe(true);

    const after = await prisma!.labOrderLine.findUnique({ where: { id: order.lines[0].id } });
    expect(after?.nameArSnapshot).toBe('الاسم وقت الطلب'); // the line did not move
    const test = await prisma!.labTest.findUnique({ where: { id: testId } });
    expect(test?.nameAr).toBe('اسم جديد تماماً'); // the catalogue did

    // and a new order picks up the new name, which is the point of a catalogue
    const fresh = await createOrder(clinicId, { patientId, testIds: [testId] });
    const freshLine = await prisma!.labOrderLine.findUnique({ where: { id: fresh.lines[0].id } });
    expect(freshLine?.nameArSnapshot).toBe('اسم جديد تماماً');
  });

  itDb('carries the unit it was ordered under, and keeps it when the catalogue changes it', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [testId] });
    const line = await prisma!.labOrderLine.findUnique({ where: { id: order.lines[0].id } });
    expect(line?.unitSnapshot).toBe('mg/dL');

    // the lab re-standardises the test onto another unit
    expect((await changeTest({ clinicId, testId, field: 'unit', value: 'µmol/L', changedById: 'manager-1' })).ok).toBe(true);

    const after = await prisma!.labOrderLine.findUnique({ where: { id: order.lines[0].id } });
    expect(after?.unitSnapshot).toBe('mg/dL'); // the printed result does not move
    const fresh = await createOrder(clinicId, { patientId, testIds: [testId] });
    const freshLine = await prisma!.labOrderLine.findUnique({ where: { id: fresh.lines[0].id } });
    expect(freshLine?.unitSnapshot).toBe('µmol/L');
  });

  itDb('adds the lab\'s home-visit fee to the total, and only when the sample is collected at home', async () => {
    await prisma!.clinic.update({ where: { id: clinicId }, data: { homeCollectionFeeMinor: 5000 } });

    const atLab = await createOrder(clinicId, { patientId, testIds: [testId] });
    expect(atLab.homeFeeMinor).toBe(0);
    expect(atLab.totalMinor).toBe(4500);

    const atHome = await createOrder(clinicId, {
      patientId, testIds: [testId], homeCollection: true, homeAddress: '12 شارع الجمهورية',
    });
    expect(atHome.homeFeeMinor).toBe(5000);
    expect(atHome.totalMinor).toBe(9500); // the fee is part of what the patient owes, from the start
  });
});
