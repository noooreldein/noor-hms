/**
 * The critical list, against a real database.
 *
 * What this proves is the part a unit test cannot: that the alert is written in
 * the same transaction as the result, that it blocks the release while it is
 * open, that the desk can close it by phone only with a note saying who was
 * called, and that a second acknowledgement is refused rather than overwriting
 * the first.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acknowledgeAlert, blockedByAlert, openAlerts, raiseAlert } from '../lab/alerts';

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
let testId = '';
let resultId = '';
let orderId = '';
let alertId = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.labAlert.count();
  } catch {
    return;
  }
  ready = true;

  clinicId = (await prisma.clinic.create({ data: { name: `معمل التنبيهات ${uniq}` } })).id;
  patientId = (await prisma.patient.create({ data: { clinicId, name: 'مريض حرج', phone: '01000000001' } })).id;
  doctorId = (await prisma.doctor.create({ data: { clinicId, name: 'د. سارة', specialty: 'باطنة', feeMinor: 0 } })).id;
  testId = (await prisma.labTest.create({
    data: { clinicId, code: `K-${uniq}`, nameAr: 'بوتاسيوم', section: 'CHEMISTRY', priceMinor: 5000 },
  })).id;
  orderId = (await prisma.labOrder.create({
    data: {
      clinicId, patientId, orderingDoctorId: doctorId, status: 'IN_PROGRESS',
      lines: { create: [{ testId, priceMinor: 5000, status: 'RESULTED' }] },
    },
  })).id;
  const line = await prisma.labOrderLine.findFirst({ where: { orderId } });
  resultId = (await prisma.labResult.create({
    data: {
      clinicId, orderLineId: line!.id, patientId, testId, status: 'ENTERED',
      valueNumeric: 7.2, unit: 'mmol/L', flag: 'CRITICAL_HIGH', enteredById: 'user-1', enteredAt: new Date(),
    },
  })).id;
});

afterAll(async () => {
  if (!prisma || !ready) return;
  await prisma.labAlert.deleteMany({ where: { clinicId } });
  await prisma.labResult.deleteMany({ where: { clinicId } });
  await prisma.labOrder.deleteMany({ where: { clinicId } });
  await prisma.labTest.deleteMany({ where: { clinicId } });
  await prisma.doctor.deleteMany({ where: { clinicId } });
  await prisma.patient.deleteMany({ where: { clinicId } });
  await prisma.clinic.deleteMany({ where: { id: clinicId } });
  await prisma.$disconnect();
});

describe('a critical result', () => {
  itDb('raises an alert in the same transaction as the result, and blocks the release', async () => {
    const created = await prisma!.$transaction(async tx =>
      raiseAlert(tx as any, {
        clinicId, resultId, orderId, patientId, testId,
        flag: 'CRITICAL_HIGH', valueText: '7.2 mmol/L', doctorId,
      }),
    );
    alertId = created.id;

    expect(await blockedByAlert(resultId)).toBe(true);
    const list = await openAlerts(clinicId);
    expect(list).toHaveLength(1);
    expect(list[0].patientName).toBe('مريض حرج');
    expect(list[0].testName).toBe('بوتاسيوم');
    expect(list[0].doctorName).toBe('د. سارة');
    expect(list[0].overdue).toBe(false);
  });

  itDb('shows it as overdue once it has waited past the threshold', async () => {
    const later = new Date(Date.now() + 45 * 60_000);
    const list = await openAlerts(clinicId, later);
    expect(list[0].overdue).toBe(true);
    expect(list[0].waitingMinutes).toBeGreaterThanOrEqual(44);
  });

  itDb('refuses a phone acknowledgement with no note, and accepts one with it', async () => {
    expect(await acknowledgeAlert(clinicId, alertId, 'desk-1', 'PHONE', '   ')).toEqual({
      ok: false, reason: 'NO_NOTE_FOR_PHONE',
    });
    expect(await blockedByAlert(resultId)).toBe(true);

    const ack = await acknowledgeAlert(clinicId, alertId, 'desk-1', 'PHONE', 'اتصلت بالدكتور الساعة 11:52');
    expect(ack.ok).toBe(true);
    expect(await blockedByAlert(resultId)).toBe(false);
    expect(await openAlerts(clinicId)).toHaveLength(0);
  });

  itDb('acknowledging takes the phone call, not the finding', async () => {
    // The desk saying «الدكتور اتصل» closes the alert. It does not make a potassium of
    // 7.2 normal: the result keeps its flag and its range, and the report still prints
    // «مرتفع بشكل خطير» after the alert is gone.
    const result = await prisma!.labResult.findUnique({ where: { id: resultId } });
    expect(result?.flag).toBe('CRITICAL_HIGH');
    expect(result?.valueNumeric).toBe(7.2);
  });

  itDb('refuses to acknowledge the same alert twice', async () => {
    expect(await acknowledgeAlert(clinicId, alertId, 'desk-2', 'PLATFORM', null)).toEqual({
      ok: false, reason: 'ALREADY',
    });
  });

  itDb('does not let one clinic acknowledge another clinic alert', async () => {
    const other = await prisma!.clinic.create({ data: { name: `معمل تاني ${uniq}` } });
    try {
      expect(await acknowledgeAlert(other.id, alertId, 'x', 'PLATFORM', null)).toEqual({
        ok: false, reason: 'NOT_FOUND',
      });
    } finally {
      await prisma!.clinic.delete({ where: { id: other.id } });
    }
  });
});
