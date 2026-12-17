/**
 * The patient's view of the lab.
 *
 * Scope and release, tested against a real database: a patient sees only their own orders, an
 * unreleased report shows no value, and a released one shows the value, the range and the approver.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrder } from '../lab/orders';
import { patientOrders, patientOrder } from '../lab/patient-portal';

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
let signerId = '';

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
  clinicId = (await prisma.clinic.create({ data: { name: `معمل المرضى ${uniq}` } })).id;
  meId = (await prisma.patientUser.create({
    data: { email: `p${uniq}@example.test`, passwordHash: 'x', name: 'مريض البوابة', phone: '01000000091', emailVerifiedAt: new Date() },
  })).id;
  minePatientId = (await prisma.patient.create({
    data: { clinicId, patientUserId: meId, name: 'مريض البوابة', phone: '01000000091', fileNo: 1 },
  })).id;
  otherPatientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض آخر', phone: '01000000092', fileNo: 2 },
  })).id;
  testId = (await prisma.labTest.create({
    data: {
      clinicId, code: `PAT-${uniq}`, nameAr: 'تحليل للمريض', nameEn: 'Patient test',
      section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'SERUM', priceMinor: 3000, unit: 'mg/dL',
    },
  })).id;
  signerId = (await prisma.user.create({
    data: { clinicId, email: `s${uniq}@example.test`, name: 'د. هدى الشافعي', passwordHash: 'x', role: 'DOCTOR' },
  })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('the patient lab portal', () => {
  itDb('shows only the patient\'s own orders', async () => {
    const mine = await createOrder(clinicId, { patientId: minePatientId, testIds: [testId] });
    const other = await createOrder(clinicId, { patientId: otherPatientId, testIds: [testId] });

    const rows = await patientOrders(meId);
    expect(rows.map(r => r.id)).toContain(mine.id);
    expect(rows.map(r => r.id)).not.toContain(other.id);
    // and another patient's order is not "forbidden": it does not exist for this login
    await expect(patientOrder(meId, other.id)).resolves.toBeNull();
  });

  itDb('an unreleased report shows no value; the released one shows the value, the range and who signed it', async () => {
    const order = await createOrder(clinicId, { patientId: minePatientId, testIds: [testId] });
    const line = (await prisma!.labOrderLine.findFirst({ where: { orderId: order.id } }))!;
    const result = await prisma!.labResult.create({
      data: {
        clinicId, orderLineId: line.id, patientId: minePatientId, testId,
        status: 'ENTERED', valueNumeric: 9.9, unit: 'mg/dL', rangeLow: 1, rangeHigh: 5,
      },
    });

    const draft = await patientOrder(meId, order.id);
    expect(draft!.released).toBe(false);
    expect(JSON.stringify(draft!.tests)).not.toContain('9.9');
    expect(draft!.tests[0].result).toMatchObject({ pending: true });

    await prisma!.labResult.update({
      where: { id: result.id },
      data: { status: 'RELEASED', releasedAt: new Date(), authorisedById: signerId, authorisedAt: new Date() },
    });
    const released = await patientOrder(meId, order.id);
    expect(released!.released).toBe(true);
    expect(released!.tests[0].result).toMatchObject({ pending: false, value: '9.9' });
    expect(released!.approvedBy).toBe('د. هدى الشافعي');
  });
});
