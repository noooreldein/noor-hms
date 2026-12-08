/**
 * The overlap rule lives in the database, so this test needs a real one.
 * It runs only when a DATABASE_URL is reachable and the migrations have been
 * applied; otherwise every case is skipped instead of failing a build.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OVERLAP_CONSTRAINT, isOverlapViolation } from '../appointment-conflict';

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

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

/** 09:00 UTC on a fixed day, as an instant. */
const slot = (startHour: number, startMin = 0) =>
  new Date(Date.UTC(2027, 2, 1, startHour, startMin, 0));

async function book(date: Date, endsAt: Date, extra: Record<string, unknown> = {}) {
  return prisma!.appointment.create({
    data: { clinicId, patientId, doctorId, date, endsAt, ...extra },
  });
}

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM pg_constraint WHERE conname = ${OVERLAP_CONSTRAINT}`;
    if (Number(rows[0]?.n ?? 0) === 0) return; // migrations not applied here

    const clinic = await prisma.clinic.create({ data: { name: `overlap-test-${Date.now()}` } });
    clinicId = clinic.id;
    const doctor = await prisma.doctor.create({
      data: { clinicId, name: 'د. اختبار', specialty: 'باطنة', slotMinutes: 30 },
    });
    doctorId = doctor.id;
    const patient = await prisma.patient.create({
      data: { clinicId, name: 'مريض اختبار', phone: '01000000000' },
    });
    patientId = patient.id;
    ready = true;
  } catch {
    ready = false;
  }
});

afterAll(async () => {
  if (prisma && ready && clinicId) {
    await prisma.clinic.delete({ where: { id: clinicId } }).catch(() => {});
  }
  await prisma?.$disconnect();
});

describe('double-booking is refused by the database', () => {
  itDb('rejects a second appointment that overlaps the same doctor', async () => {
    await book(slot(9), slot(9, 30));
    const error = await book(slot(9, 15), slot(9, 45)).then(() => null, e => e);
    expect(error).not.toBeNull();
    expect(isOverlapViolation(error)).toBe(true);
  });

  itDb('accepts a back-to-back appointment that only touches the edge', async () => {
    const created = await book(slot(9, 30), slot(10));
    expect(created.id).toBeTruthy();
  });

  itDb('accepts the same time for a different doctor', async () => {
    const other = await prisma!.doctor.create({
      data: { clinicId, name: 'د. تاني', specialty: 'أطفال' },
    });
    const created = await prisma!.appointment.create({
      data: { clinicId, patientId, doctorId: other.id, date: slot(9), endsAt: slot(9, 30) },
    });
    expect(created.id).toBeTruthy();
  });

  itDb('frees the slot the moment an appointment is cancelled', async () => {
    await prisma!.appointment.updateMany({
      where: { doctorId, status: 'SCHEDULED' },
      data: { status: 'CANCELLED' },
    });
    const created = await book(slot(9), slot(9, 30));
    expect(created.id).toBeTruthy();
  });

  itDb('lets a walk-in exist next to a booked slot', async () => {
    const created = await book(slot(9, 10), slot(9, 40), { isWalkIn: true });
    expect(created.id).toBeTruthy();
  });

  itDb('lets a soft-deleted appointment stop blocking its slot', async () => {
    await prisma!.appointment.updateMany({
      where: { doctorId },
      data: { deletedAt: new Date() },
    });
    const created = await book(slot(9), slot(9, 30));
    expect(created.id).toBeTruthy();
  });
});
