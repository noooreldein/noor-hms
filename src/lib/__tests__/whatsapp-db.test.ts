/**
 * The reminder job against a real database: it must send once, stamp the visit,
 * and leave everything outside its window alone. A reminder that repeats is
 * worse than one that never went out.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runReminders } from '../whatsapp/reminders';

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

let clinicId = '';
let doctorId = '';
let patientId = '';
let dueId = '';
let laterId = '';
let cancelledId = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.appointment.count();
  } catch {
    return;
  }
  ready = true;

  // unique per run: waPhoneNumberId is unique, and a leftover row from an
  // earlier run must not turn into a skip that hides a real failure
  const uniq = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clinic = await prisma.clinic.create({
    data: {
      name: `عيادة الواتساب ${uniq}`, timezone: 'Africa/Cairo',
      waPhone: '201000000000', waPhoneNumberId: `PNID-${uniq}`,
    },
  });
  clinicId = clinic.id;
  doctorId = (await prisma.doctor.create({
    data: { clinicId, name: 'د. سارة', specialty: 'باطنة', feeMinor: 20000 },
  })).id;
  patientId = (await prisma.patient.create({
    data: { clinicId, name: 'محمد', phone: '01000000007' },
  })).id;

  const hours = (h: number) => new Date(Date.now() + h * 3_600_000);
  const book = async (when: Date, status: 'SCHEDULED' | 'CANCELLED') =>
    (await prisma.appointment.create({
      data: {
        clinicId, doctorId, patientId, date: when,
        endsAt: new Date(when.getTime() + 20 * 60_000), status,
      },
    })).id;

  dueId = await book(hours(24), 'SCHEDULED');
  laterId = await book(hours(48), 'SCHEDULED');
  cancelledId = await book(hours(24), 'CANCELLED');
});

afterAll(async () => { await prisma?.$disconnect(); });

describe('the 24-hour reminder', () => {
  itDb('sends once for the visit that is due, and stamps it', async () => {
    const run = await runReminders({ clinicId });
    expect(run.considered).toBe(1);
    expect(run.dryRun).toBe(1);
    expect(run.failed).toBe(0);

    const appointment = await prisma!.appointment.findUniqueOrThrow({ where: { id: dueId } });
    expect(appointment.reminderSentAt).not.toBeNull();

    const log = await prisma!.whatsAppLog.findFirstOrThrow({
      where: { clinicId, kind: 'REMINDER', ref: `reminder:${dueId}` },
    });
    expect(log.status).toBe('DRY_RUN');
    expect(log.provider).toBe('dry-run');
    expect(log.templateName).toBe('appointment_reminder_24h');
    expect(log.body).toContain('تذكير بموعدك');
    expect(log.providerMessageId).toMatch(/^dry-/);
  });

  itDb('does not send it again on a second run', async () => {
    const run = await runReminders({ clinicId });
    expect(run.considered).toBe(0);
    const count = await prisma!.whatsAppLog.count({ where: { clinicId, kind: 'REMINDER' } });
    expect(count).toBe(1);
  });

  itDb('leaves tomorrow-and-a-day and cancelled visits alone', async () => {
    for (const id of [laterId, cancelledId]) {
      const a = await prisma!.appointment.findUniqueOrThrow({ where: { id } });
      expect(a.reminderSentAt).toBeNull();
    }
  });
});
