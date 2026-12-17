/**
 * What the bench consumes.
 *
 * The shelf is a ledger, not a number typed over an old one: every change to a lot's on-hand is a
 * movement row that says what happened, who did it and when, and the lot's balance is the sum of its
 * history. Stock is not a clinical fact — nothing here decides whether a result is valid, and
 * nothing here computes a test. It answers one question the lab actually loses money on: what runs
 * out before anyone notices.
 */
import { prisma } from '@/lib/db';

export const SUPPLY_CATEGORIES = ['REAGENT', 'CONTROL', 'CALIBRATOR', 'CONSUMABLE'] as const;
export type SupplyCategory = (typeof SUPPLY_CATEGORIES)[number];

/**
 * A lot within this many days of its expiry is worth a word on the screen and on the paper.
 * Two months is the order lead time for most reagents here, so it is the point at which the lab
 * still has time to do something about it.
 */
export const EXPIRY_SOON_DAYS = 60;

export type LotState = 'EMPTY' | 'EXPIRED' | 'SOON' | 'OK';

/** Where a lot stands today. Expired stock is not stock the bench can use. */
export function lotState(lot: { expiresOn: Date | string | null; onHand: number }, now: Date = new Date()): LotState {
  if (lot.onHand <= 0) return 'EMPTY';
  if (!lot.expiresOn) return 'OK';
  const expires = lot.expiresOn instanceof Date ? lot.expiresOn : new Date(lot.expiresOn);
  const days = (expires.getTime() - now.getTime()) / 86_400_000;
  if (days < 0) return 'EXPIRED';
  if (days <= EXPIRY_SOON_DAYS) return 'SOON';
  return 'OK';
}

export const MOVEMENT_KINDS = ['RECEIVED', 'CONSUMED', 'DISPOSED', 'ADJUSTED'] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];

function positiveInt(value: unknown, field: string): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${field} لازم يكون رقم أكبر من صفر`);
  return n;
}

export async function createSupply(
  clinicId: string,
  input: { code: string; nameAr: string; nameEn?: string | null; category?: string; unit?: string; supplier?: string | null; reorderAt?: number; notes?: string | null },
) {
  const code = input.code.trim().toUpperCase();
  const nameAr = input.nameAr.trim();
  if (!code) throw new Error('اكتب كود الصنف');
  if (!nameAr) throw new Error('اكتب اسم الصنف');
  const category = (input.category ?? 'REAGENT').toUpperCase();
  if (!SUPPLY_CATEGORIES.includes(category as SupplyCategory)) throw new Error('نوع الصنف غير معروف');
  return prisma.labSupply.create({
    data: {
      clinicId,
      code,
      nameAr,
      nameEn: input.nameEn ?? null,
      category,
      unit: (input.unit ?? 'علبة').trim() || 'علبة',
      supplier: input.supplier ?? null,
      reorderAt: Math.max(0, Math.trunc(Number(input.reorderAt) || 0)),
      notes: input.notes ?? null,
    },
  });
}

/** A lot arrives: the storeroom writes the lot number and the expiry off the box. */
export async function receiveLot(
  clinicId: string,
  supplyId: string,
  input: { lotNo: string; quantity: number; expiresOn?: string | Date | null; byName?: string | null; note?: string | null },
) {
  const lotNo = input.lotNo.trim();
  if (!lotNo) throw new Error('اكتب رقم الدفعة');
  const quantity = positiveInt(input.quantity, 'الكمية');
  const expiresOn = input.expiresOn ? new Date(input.expiresOn) : null;
  if (expiresOn && Number.isNaN(expiresOn.getTime())) throw new Error('تاريخ الانتهاء غير مفهوم');

  return prisma.$transaction(async tx => {
    const supply = await tx.labSupply.findFirst({ where: { id: supplyId, clinicId }, select: { id: true } });
    if (!supply) throw new Error('الصنف غير موجود');
    const existing = await tx.labSupplyLot.findUnique({ where: { supplyId_lotNo: { supplyId, lotNo } } });
    if (existing) throw new Error(`الدفعة ${lotNo} مسجلة بالفعل — سجّل الاستلام كحركة جديدة على الدفعة نفسها`);

    const lot = await tx.labSupplyLot.create({
      data: { clinicId, supplyId, lotNo, expiresOn, onHand: quantity },
    });
    await tx.labSupplyMovement.create({
      data: { clinicId, lotId: lot.id, kind: 'RECEIVED', quantity, onHandAfter: quantity, byName: input.byName ?? null, note: input.note ?? null },
    });
    return lot;
  });
}

/**
 * Taking units off a lot.
 *
 * A lot that has expired cannot be consumed: the lab throws it away, and that is a DISPOSED movement
 * with a reason, not a test run on an expired reagent. Consumption can never take a lot below zero —
 * a shelf that says minus two boxes is a shelf nobody counted.
 */
export async function moveStock(
  clinicId: string,
  lotId: string,
  input: { kind: MovementKind; quantity: number; byName?: string | null; note?: string | null; on?: Date },
) {
  if (!MOVEMENT_KINDS.includes(input.kind)) throw new Error('نوع الحركة غير معروف');
  // the sign is the direction: received is positive, consumption and disposal are negative, and a
  // count correction may go either way
  const quantity = Math.trunc(Number(input.quantity));
  if (!Number.isFinite(quantity) || quantity === 0) throw new Error('الكمية لازم تكون رقم غير صفر');
  if (input.kind === 'RECEIVED' && quantity < 0) throw new Error('الاستلام يزيد الكمية ولا ينقصها');
  if ((input.kind === 'CONSUMED' || input.kind === 'DISPOSED') && quantity > 0) throw new Error('السحب والإعدام بيقللوا المخزون');
  if (input.kind === 'DISPOSED' && !input.note?.trim()) throw new Error('لازم سبب للإعدام');

  return prisma.$transaction(async tx => {
    const lot = await tx.labSupplyLot.findFirst({
      where: { id: lotId, clinicId },
      include: { supply: { select: { nameAr: true, unit: true } } },
    });
    if (!lot) throw new Error('الدفعة غير موجودة');

    const at = input.on ?? new Date();
    if (input.kind === 'CONSUMED' && lot.expiresOn && lot.expiresOn.getTime() < at.getTime()) {
      throw new Error(`الدفعة ${lot.lotNo} منتهية — تُعدم ولا تُستهلك`);
    }
    const after = lot.onHand + quantity;
    if (after < 0) {
      throw new Error(`الدفعة فيها ${lot.onHand} ${lot.supply.unit} فقط — لا يمكن سحب ${quantity}`);
    }
    const updated = await tx.labSupplyLot.update({ where: { id: lot.id }, data: { onHand: after } });
    await tx.labSupplyMovement.create({
      data: {
        clinicId,
        lotId: lot.id,
        kind: input.kind,
        quantity,
        onHandAfter: after,
        byName: input.byName ?? null,
        note: input.note?.trim() || null,
        at,
      },
    });
    return updated;
  });
}

/** Consuming takes units off; everything else the caller passes a signed quantity for. */
export async function consume(clinicId: string, lotId: string, input: { quantity: number; byName?: string | null; note?: string | null }) {
  return moveStock(clinicId, lotId, { ...input, kind: 'CONSUMED', quantity: -positiveInt(input.quantity, 'الكمية') });
}

/** The shelf: each item with what is left, and the nearest expiry that still has stock in it. */
export async function listSupplies(clinicId: string) {
  const supplies = await prisma.labSupply.findMany({
    where: { clinicId },
    orderBy: [{ active: 'desc' }, { nameAr: 'asc' }],
    include: { lots: { orderBy: [{ expiresOn: 'asc' }, { receivedOn: 'asc' }] } },
  });
  const now = new Date();
  return supplies.map(s => {
    const states = s.lots.map(l => ({ lot: l, state: lotState(l, now) }));
    const onHand = s.lots.reduce((sum, l) => sum + l.onHand, 0);
    // what the bench can actually use: expired stock sits on the shelf but is not stock
    const usableOnHand = states.filter(x => x.state !== 'EXPIRED').reduce((sum, x) => sum + x.lot.onHand, 0);
    const expiredLots = states.filter(x => x.state === 'EXPIRED').length;
    const soonLots = states.filter(x => x.state === 'SOON').length;
    const usable = s.lots.filter(l => lotState(l, now) !== 'EXPIRED' && l.onHand > 0);
    const nextExpiry = usable.find(l => l.expiresOn)?.expiresOn ?? null;
    return {
      id: s.id,
      code: s.code,
      nameAr: s.nameAr,
      category: s.category,
      unit: s.unit,
      supplier: s.supplier,
      reorderAt: s.reorderAt,
      active: s.active,
      onHand,
      usableOnHand,
      expiredLots,
      soonLots,
      lotCount: s.lots.length,
      nextExpiry,
      // the lab's own reorder line, not a computed opinion about the future — and it is measured
      // against usable stock, because expired boxes do not cover the next run
      belowReorder: s.reorderAt > 0 && usableOnHand <= s.reorderAt,
      lots: states.map(({ lot: l, state }) => ({
        id: l.id,
        lotNo: l.lotNo,
        expiresOn: l.expiresOn,
        receivedOn: l.receivedOn,
        onHand: l.onHand,
        state,
      })),
    };
  });
}

export async function getSupply(clinicId: string, supplyId: string) {
  const supply = await prisma.labSupply.findFirst({
    where: { id: supplyId, clinicId },
    include: {
      lots: {
        orderBy: [{ expiresOn: 'asc' }, { receivedOn: 'asc' }],
        // two movements can share a millisecond — a receipt and the count correction typed right after it
        // often do — so the order needs a tiebreaker or «the last movement» is whichever row the planner
        // felt like returning, which is a wrong shelf history that only shows up sometimes
        include: { movements: { orderBy: [{ at: 'desc' }, { id: 'desc' }], take: 20 } },
      },
    },
  });
  if (!supply) return null;
  return supply;
}

/** The stock count sheet: every active item and its lots, with a blank for what is on the shelf. */
export async function countSheet(clinicId: string) {
  const supplies = await listSupplies(clinicId);
  return supplies.filter(s => s.active);
}
