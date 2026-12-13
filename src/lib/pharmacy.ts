/**
 * The pharmacy shelf.
 *
 * One rule holds the whole module together: the `stock` column is only ever
 * written by `applyStock`, and every write leaves a StockMovement row behind
 * with the balance that followed it. That is why a shelf count can always be
 * read back as a statement, and why a dispense that would go below zero is
 * refused inside the transaction instead of being fixed up later.
 */
import { Prisma, type StockReason } from '@prisma/client';
import { prisma } from './db';
import { expiredMedicineMessage } from './pharmacy-messages';

/** How many days before its expiry date a batch starts warning. */
export const EXPIRY_WARN_DAYS = 30;

export type ExpiryState = 'none' | 'ok' | 'expiring' | 'expired';

export function daysUntil(expiryDate: Date | string | null | undefined, now: Date = new Date()): number | null {
  if (!expiryDate) return null;
  const end = new Date(expiryDate);
  if (Number.isNaN(end.getTime())) return null;
  const a = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const b = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((a - b) / 86_400_000);
}

/**
 * Where a batch sits relative to its expiry date. A batch expires at the end of
 * its expiry day, so the day itself is still sellable ("expiring", not
 * "expired"); the day after is not.
 */
export function expiryState(
  expiryDate: Date | string | null | undefined,
  now: Date = new Date(),
  warnDays: number = EXPIRY_WARN_DAYS,
): ExpiryState {
  const days = daysUntil(expiryDate, now);
  if (days == null) return 'none';
  if (days < 0) return 'expired';
  if (days <= warnDays) return 'expiring';
  return 'ok';
}

export { expiredMedicineMessage } from './pharmacy-messages';

export type StockErrorCode =
  | 'NOT_FOUND'
  | 'INSUFFICIENT_STOCK'
  | 'BAD_QUANTITY'
  | 'ALREADY_VOID'
  | 'EMPTY_LINES'
  | 'EXPIRED';

export class StockError extends Error {
  code: StockErrorCode;
  available?: number;
  constructor(code: StockErrorCode, message: string, available?: number) {
    super(message);
    this.code = code;
    this.available = available;
  }
}

export interface StockChange {
  clinicId: string;
  medicineId: string;
  /** Signed: positive stock in, negative stock out. Never zero. */
  delta: number;
  reason: StockReason;
  note?: string | null;
  dispenseId?: string | null;
  prescriptionId?: string | null;
  userId?: string | null;
}

/**
 * Move stock and write the movement that explains it, inside the caller's
 * transaction. The medicine row is locked first, so two tills dispensing the
 * last box cannot both succeed.
 */
export async function applyStock(
  tx: Prisma.TransactionClient,
  change: StockChange,
): Promise<{ stock: number; movementId: string }> {
  const { clinicId, medicineId, delta } = change;
  if (!Number.isInteger(delta) || delta === 0) {
    throw new StockError('BAD_QUANTITY', 'التغيير في المخزون لازم يكون رقم صحيح غير صفر');
  }

  const locked = await tx.$queryRaw<{ id: string; stock: number; name: string; expiryDate: Date | null }[]>`
    SELECT "id", "stock", "name", "expiryDate" FROM "Medicine"
    WHERE "id" = ${medicineId} AND "clinicId" = ${clinicId}
    FOR UPDATE`;
  const medicine = locked[0];
  if (!medicine) throw new StockError('NOT_FOUND', 'الدواء غير موجود');

  // Patient safety, not paperwork: stock past its expiry date never goes to a
  // patient. It leaves the shelf only as a write-off (EXPIRED/DAMAGE), which is
  // why this check sits on the DISPENSE path and not on the movement path.
  if (change.reason === 'DISPENSE' && expiryState(medicine.expiryDate) === 'expired') {
    throw new StockError('EXPIRED', expiredMedicineMessage(medicine.name));
  }

  const next = medicine.stock + delta;
  if (next < 0) {
    throw new StockError(
      'INSUFFICIENT_STOCK',
      `المخزون لا يكفي: المتاح ${medicine.stock} فقط`,
      medicine.stock,
    );
  }

  await tx.medicine.update({ where: { id: medicineId }, data: { stock: next } });
  const movement = await tx.stockMovement.create({
    data: {
      clinicId,
      medicineId,
      delta,
      balanceAfter: next,
      reason: change.reason,
      note: change.note || null,
      dispenseId: change.dispenseId || null,
      prescriptionId: change.prescriptionId || null,
      userId: change.userId || null,
    },
  });
  return { stock: next, movementId: movement.id };
}

export interface DispenseLineInput {
  medicineId: string;
  qty: number;
}

/** Sum repeated lines for the same medicine so one row per medicine is locked. */
export function mergeLines(lines: DispenseLineInput[]): DispenseLineInput[] {
  const byId = new Map<string, number>();
  for (const line of lines) {
    const qty = Number(line.qty);
    byId.set(line.medicineId, (byId.get(line.medicineId) ?? 0) + (Number.isFinite(qty) ? qty : 0));
  }
  return [...byId.entries()].map(([medicineId, qty]) => ({ medicineId, qty }));
}

export interface DispenseInput {
  clinicId: string;
  patientId: string;
  doctorId?: string | null;
  prescriptionId?: string | null;
  lines: DispenseLineInput[];
  note?: string | null;
  userId?: string | null;
}

/**
 * Hand medicines to a patient: deduct each line, record the movement, and keep
 * the price the shelf had at that moment. All of it or none of it.
 */
export async function dispense(input: DispenseInput): Promise<{ id: string; totalMinor: number }> {
  const lines = mergeLines(input.lines).filter(l => l.qty !== 0);
  if (!lines.length) throw new StockError('EMPTY_LINES', 'أضف دواءً واحداً على الأقل');
  for (const line of lines) {
    if (!Number.isInteger(line.qty) || line.qty <= 0) {
      throw new StockError('BAD_QUANTITY', 'الكمية لازم تكون رقم صحيح أكبر من صفر');
    }
  }

  return prisma.$transaction(async tx => {
    const patient = await tx.patient.findFirst({
      where: { id: input.patientId, clinicId: input.clinicId, deletedAt: null },
      select: { id: true },
    });
    if (!patient) throw new StockError('NOT_FOUND', 'المريض غير موجود');

    if (input.doctorId) {
      const doctor = await tx.doctor.findFirst({
        where: { id: input.doctorId, clinicId: input.clinicId },
        select: { id: true },
      });
      if (!doctor) throw new StockError('NOT_FOUND', 'الطبيب غير موجود');
    }
    if (input.prescriptionId) {
      const rx = await tx.prescription.findFirst({
        where: { id: input.prescriptionId, clinicId: input.clinicId, deletedAt: null },
        select: { id: true },
      });
      if (!rx) throw new StockError('NOT_FOUND', 'الروشتة غير موجودة');
    }

    const created = await tx.dispense.create({
      data: {
        clinicId: input.clinicId,
        patientId: input.patientId,
        doctorId: input.doctorId || null,
        prescriptionId: input.prescriptionId || null,
        note: input.note || null,
        dispensedById: input.userId || null,
        totalMinor: 0,
      },
      select: { id: true },
    });

    let total = 0;
    for (const line of lines) {
      const medicine = await tx.medicine.findFirst({
        where: { id: line.medicineId, clinicId: input.clinicId },
        select: { id: true, name: true, priceMinor: true },
      });
      if (!medicine) throw new StockError('NOT_FOUND', 'الدواء غير موجود');

      await applyStock(tx, {
        clinicId: input.clinicId,
        medicineId: medicine.id,
        delta: -line.qty,
        reason: 'DISPENSE',
        dispenseId: created.id,
        prescriptionId: input.prescriptionId || null,
        userId: input.userId || null,
      });

      const lineTotal = medicine.priceMinor * line.qty;
      total += lineTotal;
      await tx.dispenseLine.create({
        data: {
          dispenseId: created.id,
          medicineId: medicine.id,
          name: medicine.name,
          qty: line.qty,
          unitPriceMinor: medicine.priceMinor,
          totalMinor: lineTotal,
        },
      });
    }

    await tx.dispense.update({ where: { id: created.id }, data: { totalMinor: total } });
    return { id: created.id, totalMinor: total };
  });
}

/**
 * Receive a delivery, with the date it expires.
 *
 * A medicine carries one expiry date, so a delivery dated later would otherwise
 * make yesterday's expired units countable again — the count would say the
 * shelf is fine while the shelf holds boxes nobody may hand over. Anything
 * still on the shelf past its date is written off first, in the same
 * transaction, and only then is the new date set: the count and the shelf never
 * disagree about what is fit for a patient.
 */
export async function receiveBatch(input: {
  clinicId: string;
  medicineId: string;
  qty: number;
  expiryDate: Date;
  note?: string | null;
  userId?: string | null;
}): Promise<{ stock: number; writtenOff: number }> {
  if (!Number.isInteger(input.qty) || input.qty <= 0) {
    throw new StockError('BAD_QUANTITY', 'كمية الاستلام لازم تكون رقم صحيح أكبر من صفر');
  }
  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<{ stock: number; expiryDate: Date | null }[]>`
      SELECT "stock", "expiryDate" FROM "Medicine"
      WHERE "id" = ${input.medicineId} AND "clinicId" = ${input.clinicId}
      FOR UPDATE`;
    const medicine = locked[0];
    if (!medicine) throw new StockError('NOT_FOUND', 'الدواء غير موجود');

    let writtenOff = 0;
    if (medicine.stock > 0 && expiryState(medicine.expiryDate) === 'expired') {
      await applyStock(tx, {
        clinicId: input.clinicId,
        medicineId: input.medicineId,
        delta: -medicine.stock,
        reason: 'EXPIRED',
        note: 'شطب قبل استلام دفعة بتاريخ صلاحية جديد',
        userId: input.userId || null,
      });
      writtenOff = medicine.stock;
    }

    await tx.medicine.update({ where: { id: input.medicineId }, data: { expiryDate: input.expiryDate } });
    const received = await applyStock(tx, {
      clinicId: input.clinicId,
      medicineId: input.medicineId,
      delta: input.qty,
      reason: 'PURCHASE',
      note: input.note || null,
      userId: input.userId || null,
    });
    return { stock: received.stock, writtenOff };
  });
}

/**
 * Cancel a dispense: the boxes come back to the shelf with a RETURN movement,
 * so the shelf count and its history stay in step.
 */
export async function voidDispense(input: {
  clinicId: string;
  dispenseId: string;
  reason?: string | null;
  userId?: string | null;
}): Promise<{ id: string; restored: number }> {
  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<{ id: string; voidedAt: Date | null }[]>`
      SELECT "id", "voidedAt" FROM "Dispense"
      WHERE "id" = ${input.dispenseId} AND "clinicId" = ${input.clinicId}
      FOR UPDATE`;
    const row = locked[0];
    if (!row) throw new StockError('NOT_FOUND', 'الصرف غير موجود');
    if (row.voidedAt) throw new StockError('ALREADY_VOID', 'الصرف ملغي بالفعل');

    const lines = await tx.dispenseLine.findMany({ where: { dispenseId: input.dispenseId } });
    for (const line of lines) {
      await applyStock(tx, {
        clinicId: input.clinicId,
        medicineId: line.medicineId,
        delta: line.qty,
        reason: 'RETURN',
        note: input.reason || 'إلغاء صرف',
        dispenseId: input.dispenseId,
        userId: input.userId || null,
      });
    }

    await tx.dispense.update({
      where: { id: input.dispenseId },
      data: {
        voidedAt: new Date(),
        voidedById: input.userId || null,
        voidReason: input.reason || null,
      },
    });
    return { id: input.dispenseId, restored: lines.reduce((s, l) => s + l.qty, 0) };
  });
}
