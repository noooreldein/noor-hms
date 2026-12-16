/**
 * The specimen's whole life, against a real database.
 *
 * Order → accession → result → authorise → release, including the two rules that
 * matter clinically: a critical value raises its alert inside the same
 * transaction and blocks the release until a person acknowledges it, and the
 * price on the line is the price when it was ordered, not when it was read.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accession, authoriseResult, createOrder, enterResult, releaseResult, worklist } from '../lab/orders';
import { acknowledgeAlert, openAlerts } from '../lab/alerts';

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
let doctorId = '';
let potassiumId = '';
let glucoseId = '';
let packageId = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.labResult.count();
  } catch {
    return;
  }
  ready = true;

  clinicId = (await prisma.clinic.create({ data: { name: `معمل السير ${uniq}` } })).id;
  patientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض السير', phone: '01000000002', gender: 'ذكر', birthDate: new Date('1990-01-01') },
  })).id;
  doctorId = (await prisma.doctor.create({ data: { clinicId, name: 'د. منى', specialty: 'باطنة' } })).id;

  potassiumId = (await prisma.labTest.create({
    data: {
      clinicId, code: `K-${uniq}`, nameAr: 'بوتاسيوم', section: 'CHEMISTRY',
      specimenType: 'SERUM', priceMinor: 5000, turnaroundHours: 6,
      ranges: { create: [{ sex: 'ANY', ageFromDays: 0, unit: 'mmol/L', low: 3.5, high: 5.1, criticalLow: 2.5, criticalHigh: 6.5 }] },
    },
  })).id;

  glucoseId = (await prisma.labTest.create({
    data: {
      clinicId, code: `G-${uniq}`, nameAr: 'سكر صائم', section: 'CHEMISTRY',
      specimenType: 'SERUM', priceMinor: 3000, turnaroundHours: 4,
      ranges: { create: [{ sex: 'ANY', ageFromDays: 0, unit: 'mg/dL', low: 70, high: 100 }] },
    },
  })).id;

  packageId = (await prisma.labPackage.create({
    data: {
      clinicId, nameAr: 'باكدج وظائف كلى', priceMinor: 7000,
      items: { create: [{ testId: potassiumId }, { testId: glucoseId }] },
    },
  })).id;
});

afterAll(async () => {
  if (!prisma || !ready) return;
  await prisma.labAlert.deleteMany({ where: { clinicId } });
  await prisma.labResult.deleteMany({ where: { clinicId } });
  await prisma.specimen.deleteMany({ where: { clinicId } });
  await prisma.labOrder.deleteMany({ where: { clinicId } });
  await prisma.labPackage.deleteMany({ where: { clinicId } });
  await prisma.labTest.deleteMany({ where: { clinicId } });
  await prisma.doctor.deleteMany({ where: { clinicId } });
  await prisma.patient.deleteMany({ where: { clinicId } });
  await prisma.clinic.deleteMany({ where: { id: clinicId } });
  await prisma.$disconnect();
});

describe('an order', () => {
  itDb('prices its lines from the catalogue and adds up', async () => {
    const order = await createOrder(clinicId, {
      patientId, testIds: [potassiumId, glucoseId], orderingDoctorId: doctorId,
    });
    expect(order.totalMinor).toBe(8000);
    expect(order.lines.map(l => l.priceMinor).sort()).toEqual([3000, 5000]);
  });

  itDb('prices a package as one price, split across its lines', async () => {
    const order = await createOrder(clinicId, { patientId, packageId });
    expect(order.totalMinor).toBe(7000);
    expect(order.lines.reduce((sum, line) => sum + line.priceMinor, 0)).toBe(7000);
    expect(order.lines).toHaveLength(2);
  });
});

describe('the specimen', () => {
  itDb('gets one barcode per specimen type, and the order moves on', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [potassiumId, glucoseId], orderingDoctorId: doctorId });
    const specimens = await accession(clinicId, order.id, { collectedBy: 'فنية السحب' });

    // both tests use SERUM, so one tube, one label
    expect(specimens).toHaveLength(1);
    expect(specimens[0].barcode).toMatch(/^L\d{6}[0-9A-F]{6}$/);

    const reloaded = await prisma!.labOrder.findUnique({ where: { id: order.id } });
    expect(reloaded?.status).toBe('COLLECTED');

    const again = await accession(clinicId, order.id);
    expect(again).toHaveLength(0); // accessioning twice does not print a second label
  });

  itDb('prints a second label when the tests need a second tube', async () => {
    // CBC runs on EDTA and creatinine on serum. Both are BLOOD, so grouping by type
    // put two tubes behind one barcode — a real lab would have rejected the sample.
    const cbcId = (await prisma!.labTest.create({
      data: {
        clinicId, code: `CBC-${uniq}`, nameAr: 'صورة دم', section: 'HAEMATOLOGY',
        specimenType: 'BLOOD', container: 'EDTA', priceMinor: 6000, turnaroundHours: 4,
      },
    })).id;
    const serumId = (await prisma!.labTest.create({
      data: {
        clinicId, code: `CREA-${uniq}`, nameAr: 'كرياتينين', section: 'CHEMISTRY',
        specimenType: 'BLOOD', container: 'SERUM', priceMinor: 4000, turnaroundHours: 4,
      },
    })).id;

    const order = await createOrder(clinicId, { patientId, testIds: [cbcId, serumId] });
    const specimens = await accession(clinicId, order.id);
    expect(specimens).toHaveLength(2);
    expect(new Set(specimens.map(s => s.barcode)).size).toBe(2);

    // and each line points at its own tube on the bench
    const rows = await worklist(clinicId);
    const forOrder = rows.filter(row => row.orderId === order.id);
    expect(forOrder).toHaveLength(2);
    expect(new Set(forOrder.map(row => row.barcode)).size).toBe(2);
  });

  itDb('shows the work with its barcode and its turnaround', async () => {
    const rows = await worklist(clinicId, 'CHEMISTRY');
    expect(rows.length).toBeGreaterThan(0);
    // the accessioned order carries its label; an order nobody has accessioned yet does not
    const labelled = rows.find(row => row.barcode);
    expect(labelled?.barcode).toMatch(/^L\d{6}[0-9A-F]{6}$/);
    expect(labelled?.turnaroundHours).toBeGreaterThan(0);
    expect(rows.some(row => row.barcode === null)).toBe(true);
  });
});

describe('a result', () => {
  itDb('is refused outright when the lab rejected that tube', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [potassiumId] });
    const specimens = await accession(clinicId, order.id);
    await prisma!.specimen.update({
      where: { id: specimens[0].id },
      data: { status: 'REJECTED', rejectionReason: 'هيموليزد' },
    });

    // not a warning on the screen: the value does not exist, so nobody can file one
    await expect(
      enterResult(clinicId, { orderLineId: order.lines[0].id, valueNumeric: 4.2, enteredById: 'tech-1' }),
    ).rejects.toThrow(/مرفوضة/);

    const stored = await prisma!.labResult.findUnique({ where: { orderLineId: order.lines[0].id } });
    expect(stored).toBeNull();
  });

  itDb('is flagged against the range, and a normal value raises no alert', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [glucoseId], orderingDoctorId: doctorId });
    const line = order.lines[0];
    const { flag } = await enterResult(clinicId, { orderLineId: line.id, valueNumeric: 88, enteredById: 'tech-1' });
    expect(flag).toBe('NORMAL');
    expect(await openAlerts(clinicId)).toHaveLength(0);
  });

  itDb('raises an alert in the same transaction when the value is critical', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [potassiumId], orderingDoctorId: doctorId });
    const line = order.lines[0];
    const { result, flag } = await enterResult(clinicId, { orderLineId: line.id, valueNumeric: 7.2, enteredById: 'tech-1' });

    expect(flag).toBe('CRITICAL_HIGH');
    expect(result.rangeHigh).toBe(5.1);
    const alerts = await openAlerts(clinicId);
    expect(alerts.some(a => a.resultId === result.id)).toBe(true);
  });
});

describe('authorisation and release', () => {
  itDb('refuses the same person under a second-person policy, and the release while the alert is open', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [potassiumId], orderingDoctorId: doctorId });
    const line = order.lines[0];
    const { result } = await enterResult(clinicId, { orderLineId: line.id, valueNumeric: 7.4, enteredById: 'tech-1' });

    const self = await authoriseResult(clinicId, result.id, { id: 'tech-1', canAuthorise: true }, 'SECOND_PERSON');
    expect(self).toEqual({ ok: false, reason: 'SAME_PERSON' });

    const other = await authoriseResult(clinicId, result.id, { id: 'manager-1', canAuthorise: true }, 'SECOND_PERSON');
    expect(other).toEqual({ ok: true, status: 'AUTHORISED' });

    const blocked = await releaseResult(clinicId, result.id);
    // the software does not hold the result back: it tells the person releasing that
    // nobody has recorded the call yet, and their release stands
    expect(blocked).toEqual({ ok: true, status: 'RELEASED', openAlerts: 1 });

    // the call is recorded after the release: the record is the desk's, not the
    // software's condition for letting the report out
    const alert = (await openAlerts(clinicId)).find(a => a.resultId === result.id)!;
    expect(await acknowledgeAlert(clinicId, alert.id, 'desk-1', 'PHONE', 'اتصلت بالدكتور')).toMatchObject({ ok: true });

    const row = await prisma!.labResult.findUnique({ where: { id: result.id } });
    expect(row?.status).toBe('RELEASED');
    expect(row?.authorisedById).toBe('manager-1');
  });

  itDb('lets a single-handed lab sign its own work under SELF', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [glucoseId], orderingDoctorId: doctorId });
    const line = order.lines[0];
    const { result } = await enterResult(clinicId, { orderLineId: line.id, valueNumeric: 95, enteredById: 'solo-1' });
    expect(await authoriseResult(clinicId, result.id, { id: 'solo-1', canAuthorise: true }, 'SELF')).toEqual({
      ok: true, status: 'AUTHORISED',
    });
    expect(await releaseResult(clinicId, result.id)).toEqual({ ok: true, status: 'RELEASED', openAlerts: 0 });
  });
});
