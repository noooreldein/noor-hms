/**
 * A catalogue change is an event.
 *
 * The value changes for the next order, and the history keeps what it was, when it applies,
 * who did it and why — so a bill issued last month still explains the price it used.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogue, changeTest, testHistory } from '../lab/catalogue';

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
    await prisma.labTestChange.count();
  } catch {
    return;
  }
  ready = true;
  clinicId = (await prisma.clinic.create({ data: { name: `معمل الكتالوج ${uniq}` } })).id;
  testId = (await prisma.labTest.create({
    data: {
      clinicId, code: `CAT-${uniq}`, nameAr: 'تحليل الكتالوج', section: 'CHEMISTRY',
      specimenType: 'BLOOD', container: 'SERUM', priceMinor: 5000, turnaroundHours: 4,
    },
  })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('a catalogue change', () => {
  itDb('refuses a price change with no reason', async () => {
    expect(await changeTest({ clinicId, testId, field: 'priceMinor', value: 6000, changedById: 'manager-1' }))
      .toEqual({ ok: false, reason: 'REASON_REQUIRED' });
  });

  itDb('refuses a future effective date rather than half-applying it', async () => {
    const future = new Date(Date.now() + 7 * 24 * 3600_000);
    expect(await changeTest({
      clinicId, testId, field: 'priceMinor', value: 7000, effectiveFrom: future,
      reason: 'سعر من أول الشهر', changedById: 'manager-1',
    })).toEqual({ ok: false, reason: 'FUTURE_NOT_ALLOWED' });

    // and the test still carries the old price: nothing was applied early
    const test = await prisma!.labTest.findUnique({ where: { id: testId } });
    expect(test?.priceMinor).toBe(5000);
  });

  itDb('records what it was, what it became, when it applies, who and why', async () => {
    const effectiveFrom = new Date();
    const outcome = await changeTest({
      clinicId, testId, field: 'priceMinor', value: 6000,
      effectiveFrom, reason: 'زيادة سعر الكاشف', changedById: 'manager-1',
    });
    expect(outcome.ok).toBe(true);

    const test = await prisma!.labTest.findUnique({ where: { id: testId } });
    expect(test?.priceMinor).toBe(6000); // the next order uses the new price

    const history = await testHistory(clinicId, testId);
    expect(history[0]).toMatchObject({ field: 'priceMinor', oldValue: '5000', newValue: '6000', reason: 'زيادة سعر الكاشف' });
    expect(history[0].effectiveFrom.getTime()).toBeLessThanOrEqual(Date.now());
    expect(history[0].changedById).toBe('manager-1');
  });

  itDb('refuses a change that changes nothing, rather than logging noise', async () => {
    expect(await changeTest({ clinicId, testId, field: 'priceMinor', value: 6000, reason: 'x', changedById: 'manager-1' }))
      .toEqual({ ok: false, reason: 'UNCHANGED' });
  });

  itDb('takes a turnaround change without a reason, because it is not money', async () => {
    expect((await changeTest({ clinicId, testId, field: 'turnaroundHours', value: 6, changedById: 'manager-1' })).ok).toBe(true);
    const history = await testHistory(clinicId, testId);
    expect(history.some(h => h.field === 'turnaroundHours' && h.oldValue === '4' && h.newValue === '6')).toBe(true);
  });

  itDb('refuses a field nobody may edit', async () => {
    expect(await changeTest({ clinicId, testId, field: 'clinicId' as any, value: 'x', changedById: 'manager-1' }))
      .toEqual({ ok: false, reason: 'NOT_EDITABLE' });
  });

  itDb('shows the current catalogue with each test’s last change', async () => {
    const rows = await catalogue(clinicId);
    const row = rows.find(r => r.id === testId)!;
    expect(row.priceMinor).toBe(6000);
    expect(row.turnaroundHours).toBe(6);
    expect(['turnaroundHours', 'priceMinor']).toContain(row.lastChange?.field);
  });
});
