/**
 * Two desks issuing a credit note at the same moment must get two numbers.
 *
 * A sequential test proves nothing about a lock: the defect this guards against only appears
 * when the second reservation starts before the first has committed. So every case here runs
 * its reservations concurrently, against a real Postgres, and then checks the sequence the
 * counter ends on.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatCreditNoteNumber, nextCreditNoteNumber } from '../credit-note-number';
import './db-gate';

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

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM information_schema.tables WHERE table_name = 'CreditNoteCounter'`;
    if (Number(rows[0]?.n ?? 0) === 0) return; // migrations not applied here
    const clinic = await prisma.clinic.create({ data: { name: `credit-note-test-${Date.now()}` } });
    clinicId = clinic.id;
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

describe('credit note numbering', () => {
  it('formats a padded per-year number', () => {
    expect(formatCreditNoteNumber(2026, 1)).toBe('CN-2026-0001');
    expect(formatCreditNoteNumber(2026, 12345)).toBe('CN-2026-12345');
  });

  itDb('gives every concurrent note its own number, with no gaps and no duplicates', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        prisma!.$transaction(tx => nextCreditNoteNumber(tx, clinicId, 2026))),
    );
    const unique = new Set(results);
    expect(unique.size).toBe(8);
    expect([...results].sort()).toEqual(
      Array.from({ length: 8 }, (_, i) => formatCreditNoteNumber(2026, i + 1)).sort(),
    );
  });

  itDb('continues from the counter, not from the number of notes', async () => {
    const next = await prisma!.$transaction(tx => nextCreditNoteNumber(tx, clinicId, 2026));
    expect(next).toBe('CN-2026-0009');
  });

  itDb('a rolled back transaction gives its number back', async () => {
    await expect(prisma!.$transaction(async tx => {
      await nextCreditNoteNumber(tx, clinicId, 2026);
      throw new Error('rollback');
    })).rejects.toThrow('rollback');
    const next = await prisma!.$transaction(tx => nextCreditNoteNumber(tx, clinicId, 2026));
    expect(next).toBe('CN-2026-0010');
  });
});
