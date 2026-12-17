/**
 * The shelf.
 *
 * Stock rules against a real database: a lot arrives once, a lot is never taken below zero, an
 * expired lot is disposed rather than consumed, and the number on the item is the sum of the lot
 * balances, each of which is the sum of its movements.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSupply, receiveLot, consume, moveStock, listSupplies, lotState } from '../lab/supplies';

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

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.labSupply.count();
  } catch {
    return;
  }
  ready = true;
  clinicId = (await prisma.clinic.create({ data: { name: `معمل المخزون ${uniq}` } })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('the shelf', () => {
  itDb('a lot arrives with its number, its expiry and a movement that says so', async () => {
    const supply = await createSupply(clinicId, { code: `R${uniq}1`, nameAr: 'كاشف جلوكوز', unit: 'علبة', reorderAt: 2 });
    const lot = await receiveLot(clinicId, supply.id, { lotNo: 'L-1', quantity: 5, expiresOn: '2027-06-30', byName: 'هدى' });
    expect(lot.onHand).toBe(5);
    const movements = await prisma!.labSupplyMovement.findMany({ where: { lotId: lot.id } });
    expect(movements).toHaveLength(1);
    expect(movements[0].kind).toBe('RECEIVED');
    expect(movements[0].onHandAfter).toBe(5);
    // the same lot number twice is a typo, not a second delivery
    await expect(receiveLot(clinicId, supply.id, { lotNo: 'L-1', quantity: 3 })).rejects.toThrow();
  });

  itDb('consumption never takes a lot below zero, and every move leaves a row', async () => {
    const supply = await createSupply(clinicId, { code: `R${uniq}2`, nameAr: 'كنترول طبيعي', unit: 'قطعة' });
    const lot = await receiveLot(clinicId, supply.id, { lotNo: 'C-1', quantity: 3 });
    await consume(clinicId, lot.id, { quantity: 2, byName: 'هدى', note: 'شغل يوم' });
    await expect(consume(clinicId, lot.id, { quantity: 5 })).rejects.toThrow();
    const after = await prisma!.labSupplyLot.findUnique({ where: { id: lot.id } });
    expect(after!.onHand).toBe(1);
    const rows = await prisma!.labSupplyMovement.count({ where: { lotId: lot.id } });
    expect(rows).toBe(2);
  });

  itDb('an expired lot is disposed, not consumed, and disposal has to say why', async () => {
    const supply = await createSupply(clinicId, { code: `R${uniq}3`, nameAr: 'كاشف منتهي', unit: 'علبة' });
    const lot = await receiveLot(clinicId, supply.id, { lotNo: 'E-1', quantity: 4, expiresOn: '2026-01-01' });
    await expect(consume(clinicId, lot.id, { quantity: 1 })).rejects.toThrow();
    await expect(moveStock(clinicId, lot.id, { kind: 'DISPOSED', quantity: -4 })).rejects.toThrow();
    const disposed = await moveStock(clinicId, lot.id, { kind: 'DISPOSED', quantity: -4, note: 'منتهي' });
    expect(disposed.onHand).toBe(0);
  });

  itDb('the item is the sum of its lots, and the nearest expiry is the one with stock left', async () => {
    const supply = await createSupply(clinicId, { code: `R${uniq}4`, nameAr: 'كاشف بكوطين', unit: 'علبة', reorderAt: 3 });
    await receiveLot(clinicId, supply.id, { lotNo: 'A', quantity: 2, expiresOn: '2027-01-31' });
    const late = await receiveLot(clinicId, supply.id, { lotNo: 'B', quantity: 4, expiresOn: '2027-12-31' });
    const row = (await listSupplies(clinicId)).find(s => s.id === supply.id)!;
    expect(row.onHand).toBe(6);
    expect(row.lotCount).toBe(2);
    expect(row.nextExpiry?.toISOString().slice(0, 10)).toBe('2027-01-31');
    expect(row.belowReorder).toBe(false);

    // an expired-by-date lot that is emptied stops being the nearest expiry
    await moveStock(clinicId, late.id, { kind: 'DISPOSED', quantity: -4, note: 'تكسير' });
    const after = (await listSupplies(clinicId)).find(s => s.id === supply.id)!;
    expect(after.onHand).toBe(2);
    expect(after.belowReorder).toBe(true);
  });

  itDb('expired stock is on the shelf but is not stock: it is named and kept out of the usable total', async () => {
    const supply = await createSupply(clinicId, { code: `R${uniq}6`, nameAr: 'كاشف بتاريخين', unit: 'علبة', reorderAt: 5 });
    await receiveLot(clinicId, supply.id, { lotNo: 'OLD', quantity: 4, expiresOn: '2026-01-31' });
    await receiveLot(clinicId, supply.id, { lotNo: 'SOON', quantity: 3, expiresOn: '2026-12-31' });
    await receiveLot(clinicId, supply.id, { lotNo: 'FINE', quantity: 2, expiresOn: '2028-06-30' });

    const row = (await listSupplies(clinicId)).find(s => s.id === supply.id)!;
    expect(row.onHand).toBe(9);
    // 4 of the 9 are expired, and an expired box does not cover the next run
    expect(row.usableOnHand).toBe(5);
    expect(row.expiredLots).toBe(1);
    expect(row.soonLots).toBe(1);
    expect(row.belowReorder).toBe(true); // reorder line 5, usable 5
    expect(row.nextExpiry?.toISOString().slice(0, 10)).toBe('2026-12-31');

    const now = new Date('2026-12-17T09:00:00Z');
    expect(lotState({ expiresOn: '2026-11-30', onHand: 2 }, now)).toBe('EXPIRED');
    expect(lotState({ expiresOn: '2026-12-31', onHand: 2 }, now)).toBe('SOON');
    expect(lotState({ expiresOn: '2027-06-30', onHand: 2 }, now)).toBe('OK');
    expect(lotState({ expiresOn: null, onHand: 2 }, now)).toBe('OK');
    expect(lotState({ expiresOn: '2026-11-30', onHand: 0 }, now)).toBe('EMPTY');
  });

  itDb('a count correction keeps both numbers: the delta and who entered it', async () => {
    const supply = await createSupply(clinicId, { code: `R${uniq}5`, nameAr: 'مستهلكات أطراف ماصة', unit: 'علبة' });
    const lot = await receiveLot(clinicId, supply.id, { lotNo: 'T-1', quantity: 10 });
    const corrected = await moveStock(clinicId, lot.id, { kind: 'ADJUSTED', quantity: -2, note: 'الجرد لقى 8', byName: 'سلمى' });
    expect(corrected.onHand).toBe(8);
    // the receipt and the correction can land in the same millisecond: without a tiebreaker this read
    // returned the receipt once in every few runs, which is how this test became the flake
    const last = await prisma!.labSupplyMovement.findFirst({ where: { lotId: lot.id }, orderBy: [{ at: 'desc' }, { id: 'desc' }] });
    expect(last!.kind).toBe('ADJUSTED');
    expect(last!.quantity).toBe(-2);
    expect(last!.note).toBe('الجرد لقى 8');
    expect(last!.byName).toBe('سلمى');
  });
});
