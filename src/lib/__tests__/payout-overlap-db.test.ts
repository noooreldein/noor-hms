/**
 * A doctor's payout covers a period, and two payouts covering the same days pay the same
 * visits twice. `createPayout` used to refuse only an identical period, which is the
 * narrowest case: the demo data already held 29/11–06/12 and 06/12–14/12 next to a
 * December window of 01/12–01/01, so pressing «اعمل مستخلص الشهر» would have paid
 * 01/12–14/12 a second time.
 *
 * Needs a real database for the same reason the money test does — the guard is a query —
 * and skips itself when none is reachable.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ShareError, createPayout } from '../doctor-share';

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

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM information_schema.tables WHERE table_name = 'DoctorPayout'`;
    if (Number(rows[0]?.n ?? 0) === 0) return;

    const clinic = await prisma.clinic.create({ data: { name: `payout-test-${Date.now()}` } });
    clinicId = clinic.id;
    const doctor = await prisma.doctor.create({
      data: { clinicId, name: 'د. مستخلص اختبار', specialty: 'باطنة', feeMinor: 30000 },
    });
    doctorId = doctor.id;
    ready = true;
  } catch {
    ready = false;
  }
});

afterAll(async () => {
  if (!prisma || !ready) return;
  await prisma.clinic.delete({ where: { id: clinicId } }).catch(() => {});
  await prisma.$disconnect();
});

const raise = (from: string, to: string) =>
  createPayout({ clinicId, doctorId, periodStart: d(from), periodEnd: d(to), userId: 'test-user' });

describe('a payout period cannot overlap one already raised', () => {
  itDb('accepts adjacent weeks: a period that starts where the last one ended', async () => {
    const first = await raise('2026-12-01', '2026-12-08');
    expect(first.id).toBeTruthy();
    // touching, not overlapping: the clinic splits a month into weeks this way, and
    // refusing this would make the second week of every month impossible
    const second = await raise('2026-12-08', '2026-12-15');
    expect(second.id).toBeTruthy();
  });

  itDb('refuses a period that overlaps, and names the payout that covers it', async () => {
    await raise('2026-12-15', '2026-12-22');
    // 15/12–01/01 covers days the 15/12–22/12 payout already holds
    await expect(raise('2026-12-15', '2027-01-01')).rejects.toMatchObject({ code: 'OVERLAPS' });
    let err: ShareError | null = null;
    try {
      await raise('2026-12-20', '2026-12-27');
    } catch (e) {
      err = e as ShareError;
    }
    expect(err).toBeInstanceOf(ShareError);
    expect(err!.code).toBe('OVERLAPS');
    // the message says which dates are already covered, so the person can act on it
    expect(err!.message).toMatch(/15\/12\/2026/);
    expect(err!.message).toMatch(/22\/12\/2026/);
  });

  itDb('still refuses the identical period with its own message', async () => {
    await expect(raise('2026-12-01', '2026-12-08')).rejects.toMatchObject({ code: 'ALREADY_EXISTS' });
  });

  itDb('refuses a period that ends before it starts, rather than treating it as empty', async () => {
    await expect(raise('2026-12-22', '2026-12-15')).rejects.toMatchObject({ code: 'BAD_PERIOD' });
  });
});
