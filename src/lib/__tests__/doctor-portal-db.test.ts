/**
 * The referring doctor's view.
 *
 * The rules are about scope, so they are tested against a real database: a doctor sees their own
 * orders and nobody else's, a draft result shows no value, a released one does, and a doctor cannot
 * order for a patient who was never theirs.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrder } from '../lab/orders';
import { doctorOrders, doctorOrder, doctorPatients, doctorPlaceOrder } from '../lab/doctor-portal';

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
let mine = '';
let theirs = '';
let myPatient = '';
let otherPatient = '';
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
    await prisma.doctorUser.count();
  } catch {
    return;
  }
  ready = true;
  clinicId = (await prisma.clinic.create({ data: { name: `معمل الأطباء ${uniq}` } })).id;
  mine = (await prisma.doctor.create({ data: { clinicId, name: 'د. صاحب الطلب', specialty: 'باطنة' } })).id;
  theirs = (await prisma.doctor.create({ data: { clinicId, name: 'د. تاني', specialty: 'باطنة' } })).id;
  myPatient = (await prisma.patient.create({ data: { clinicId, name: 'مريض الدكتور', phone: '01000000071' } })).id;
  otherPatient = (await prisma.patient.create({ data: { clinicId, name: 'مريض تاني', phone: '01000000072' } })).id;
  testId = (await prisma.labTest.create({
    data: {
      clinicId, code: `DOC-${uniq}`, nameAr: 'تحليل للطبيب', nameEn: 'Doctor test',
      section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'SERUM', priceMinor: 4000, unit: 'mg/dL',
    },
  })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('the doctor portal', () => {
  itDb('shows the doctor their own orders only', async () => {
    const own = await createOrder(clinicId, { patientId: myPatient, testIds: [testId], orderingDoctorId: mine });
    await createOrder(clinicId, { patientId: otherPatient, testIds: [testId], orderingDoctorId: theirs });

    const rows = await doctorOrders(clinicId, mine);
    expect(rows.map(r => r.id)).toContain(own.id);
    expect(rows).toHaveLength(1);
    // and the other doctor's order is not merely hidden on a screen: it is not in this query
    const otherRows = await doctorOrders(clinicId, theirs);
    expect(otherRows.map(r => r.id)).not.toContain(own.id);
    await expect(doctorOrder(clinicId, mine, (await prisma!.labOrder.findFirst({ where: { orderingDoctorId: theirs } }))!.id)).resolves.toBeNull();
  });

  itDb('a draft result shows no value; the same result released does', async () => {
    const order = await createOrder(clinicId, { patientId: myPatient, testIds: [testId], orderingDoctorId: mine });
    const line = (await prisma!.labOrderLine.findFirst({ where: { orderId: order.id } }))!;
    const result = await prisma!.labResult.create({
      data: { clinicId, orderLineId: line.id, patientId: myPatient, testId, status: 'ENTERED', valueNumeric: 7.4, unit: 'mg/dL' },
    });

    const draft = await doctorOrder(clinicId, mine, order.id);
    expect(draft!.released).toBe(false);
    expect(draft!.tests[0].result).toMatchObject({ pending: true });
    expect(JSON.stringify(draft!.tests[0].result)).not.toContain('7.4');

    await prisma!.labResult.update({ where: { id: result.id }, data: { status: 'RELEASED', releasedAt: new Date() } });
    const released = await doctorOrder(clinicId, mine, order.id);
    expect(released!.released).toBe(true);
    expect(released!.tests[0].result).toMatchObject({ pending: false, value: '7.4' });
  });

  itDb('orders only for a patient already theirs, and the new order lands under their name', async () => {
    await expect(doctorPlaceOrder(clinicId, mine, { patientId: otherPatient, testIds: [testId] })).rejects.toThrow();
    const placed = await doctorPlaceOrder(clinicId, mine, { patientId: myPatient, testIds: [testId] });
    const stored = await prisma!.labOrder.findUnique({ where: { id: placed.id } });
    expect(stored!.orderingDoctorId).toBe(mine);
    const patients = await doctorPatients(clinicId, mine);
    expect(patients.map(p => p.id)).toContain(myPatient);
    expect(patients.map(p => p.id)).not.toContain(otherPatient);
  });
});
