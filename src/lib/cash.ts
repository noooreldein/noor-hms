/**
 * The clinic's cash drawer.
 *
 * The same shape as the restaurant's drawer, because a person who learns one
 * Madar product should not meet a different one in the next: a cash point is
 * where money physically sits (the reception till, and one per person who holds
 * cash), a day row per point per business day, and the expected figure summed
 * from the payments that were taken in cash rather than written down and left
 * to go stale.
 *
 * Two counts are kept apart on purpose. `countedMinor` is what the person who
 * held the money counted; `handoverMinor` is what the receiver counted when it
 * changed hands. Neither overwrites the other, so a disagreement stays visible
 * instead of being settled by whoever typed last.
 */
import { prisma } from './db';
import { getClinicTimezone } from './scheduling-service';
import { addDaysToDateKey, dateKeyInZone, zonedWallClockToUtc } from './time';

export const DRAWER_CLOSED_MESSAGE =
  'افتح الدرج الأول قبل ما تقبض كاش — الكاش مش بيتقبض من غير وردية مفتوحة.';

export class CashError extends Error {
  code: 'ALREADY_CLOSED' | 'NOT_OPEN' | 'NOT_FOUND';
  constructor(code: CashError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

const dayRow = (dateKey: string) => new Date(`${dateKey}T00:00:00Z`);

export async function businessDayKey(clinicId: string, at: Date = new Date()): Promise<string> {
  return dateKeyInZone(at, await getClinicTimezone(clinicId));
}

/** The point a person holds money at, created the first time they need it. */
export async function userPoint(clinicId: string, userId: string, name: string) {
  return prisma.cashPoint.upsert({
    where: { clinicId_key: { clinicId, key: `user:${userId}` } },
    create: { clinicId, key: `user:${userId}`, kind: 'USER', userId, name },
    update: { name },
  });
}

/** The desk's till, for cash that was not taken under anybody's own point. */
export async function tillPoint(clinicId: string) {
  return prisma.cashPoint.upsert({
    where: { clinicId_key: { clinicId, key: 'till' } },
    create: { clinicId, key: 'till', kind: 'TILL', name: 'درج الكاشير' },
    update: {},
  });
}

/** What one point took in cash on one business day, from the payments themselves. */
export async function takenMinor(clinicId: string, point: { userId: string | null }, dayKey: string): Promise<number> {
  const timeZone = await getClinicTimezone(clinicId);
  const start = zonedWallClockToUtc(dayKey, 0, timeZone);
  const end = zonedWallClockToUtc(addDaysToDateKey(dayKey, 1), 0, timeZone);
  const payments = await prisma.payment.findMany({
    where: {
      clinicId,
      voidedAt: null,
      method: 'CASH',
      receivedAt: { gte: start, lt: end },
      // a person's point holds the cash they took; the till holds what was not
      // taken under anyone's own point
      receivedById: point.userId ?? null,
    },
    select: { amountMinor: true },
  });
  return payments.reduce((sum, p) => sum + p.amountMinor, 0);
}

export interface DrawerRow {
  pointId: string;
  kind: string;
  userId: string | null;
  name: string;
  openingFloatMinor: number;
  takenMinor: number;
  expectedMinor: number;
  countedMinor: number | null;
  handoverMinor: number | null;
  differenceMinor: number | null;
  /** 'none' means no drawer was opened at this point on that day at all, which is
   *  not the same as one that opened and closed: the screen says different things. */
  status: 'open' | 'closed' | 'none';
  openedAt: Date | null;
  closedAt: Date | null;
  note: string | null;
}

/** The board: every cash point, what it started with, took, and should hold. */
export async function cashBoard(clinicId: string, dayKey?: string): Promise<{ day: string; points: DrawerRow[] }> {
  const day = dayKey ?? (await businessDayKey(clinicId));
  const points = await prisma.cashPoint.findMany({ where: { clinicId, active: true }, orderBy: [{ kind: 'asc' }, { name: 'asc' }] });
  const days = await prisma.cashDay.findMany({ where: { clinicId, businessDay: dayRow(day) } });
  const byPoint = new Map(days.map(d => [d.pointId, d]));

  const rows: DrawerRow[] = [];
  for (const point of points) {
    const row = byPoint.get(point.id);
    const taken = await takenMinor(clinicId, point, day);
    const opening = row?.openingFloatMinor ?? 0;
    rows.push({
      pointId: point.id,
      kind: point.kind,
      userId: point.userId,
      name: point.name,
      openingFloatMinor: opening,
      takenMinor: taken,
      expectedMinor: opening + taken,
      countedMinor: row?.countedMinor ?? null,
      handoverMinor: row?.handoverMinor ?? null,
      differenceMinor: row?.differenceMinor ?? null,
      status: row ? (row.status as 'open' | 'closed') : 'none',
      openedAt: row?.openedAt ?? null,
      closedAt: row?.closedAt ?? null,
      note: row?.note ?? null,
    });
  }
  return { day, points: rows };
}

export async function drawerOpen(clinicId: string, userId: string): Promise<boolean> {
  const point = await userPoint(clinicId, userId, '');
  const day = await businessDayKey(clinicId);
  const row = await prisma.cashDay.findUnique({
    where: { pointId_businessDay: { pointId: point.id, businessDay: dayRow(day) } },
    select: { status: true },
  });
  return row?.status === 'open';
}

export async function openDrawer(params: {
  clinicId: string; userId: string; name: string; openingFloatMinor: number;
}) {
  const { clinicId, userId, name, openingFloatMinor } = params;
  if (!Number.isInteger(openingFloatMinor) || openingFloatMinor < 0) {
    throw new CashError('NOT_OPEN', 'العُهدة الافتتاحية لازم تكون مبلغاً صحيحاً غير سالب');
  }
  const point = await userPoint(clinicId, userId, name || 'الكاشير');
  const day = await businessDayKey(clinicId);
  const existing = await prisma.cashDay.findUnique({
    where: { pointId_businessDay: { pointId: point.id, businessDay: dayRow(day) } },
  });
  if (existing?.status === 'open') return { alreadyOpen: true as const, day, row: existing };
  if (existing) {
    // a drawer that already closed today says so, with the count that closed it,
    // rather than reporting success and changing nothing
    throw new CashError(
      'ALREADY_CLOSED',
      `الدرج اتقفل النهاردة بجرد ${existing.countedMinor ?? 0} — مفيش وردية تانية في نفس اليوم.`,
    );
  }
  const row = await prisma.cashDay.create({
    data: {
      clinicId, pointId: point.id, businessDay: dayRow(day),
      openingFloatMinor, status: 'open', openedById: userId,
    },
  });
  return { alreadyOpen: false as const, day, row };
}

export async function closeDrawer(params: {
  clinicId: string; userId: string; name: string;
  countedMinor: number; handoverMinor?: number | null; note?: string | null;
}) {
  const { clinicId, userId, name, countedMinor, handoverMinor, note } = params;
  if (!Number.isInteger(countedMinor) || countedMinor < 0) {
    throw new CashError('NOT_OPEN', 'الجرد لازم يكون مبلغاً صحيحاً غير سالب');
  }
  const point = await userPoint(clinicId, userId, name || 'الكاشير');
  const day = await businessDayKey(clinicId);
  const existing = await prisma.cashDay.findUnique({
    where: { pointId_businessDay: { pointId: point.id, businessDay: dayRow(day) } },
  });
  if (!existing || existing.status !== 'open') {
    throw new CashError('NOT_OPEN', 'مفيش درج مفتوح للكاشير ده النهاردة.');
  }
  const taken = await takenMinor(clinicId, point, day);
  const expected = existing.openingFloatMinor + taken;
  const row = await prisma.cashDay.update({
    where: { id: existing.id },
    data: {
      countedMinor,
      handoverMinor: handoverMinor ?? null,
      differenceMinor: countedMinor - expected,
      note: note ?? null,
      status: 'closed',
      closedById: userId,
      closedAt: new Date(),
    },
  });
  return { day, expectedMinor: expected, takenMinor: taken, row };
}
