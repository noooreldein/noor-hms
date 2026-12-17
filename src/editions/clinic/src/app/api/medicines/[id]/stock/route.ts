import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { StockError, applyStock, receiveBatch } from '@/lib/pharmacy';

/**
 * Move stock by hand: receive a delivery, correct a count after a physical
 * stock take, or write off a batch that expired or broke. Every one of these
 * goes through applyStock, so it lands in the same history as a dispense.
 */
const REASONS = new Set(['PURCHASE', 'ADJUSTMENT', 'EXPIRED', 'DAMAGE', 'RETURN']);

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body) return bad('طلب غير صالح');

  const reason = String(body.reason ?? 'ADJUSTMENT');
  if (!REASONS.has(reason)) return bad('سبب غير صالح — الصرف بيتم من شاشة الصرف');

  // `qty` is what the desk types (always positive); `delta` is the signed form.
  const raw = body.delta != null ? Number(body.delta) : Number(body.qty);
  if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw === 0) return bad('الكمية لازم تكون رقم صحيح غير صفر');
  const delta = body.delta != null ? raw : reason === 'PURCHASE' || reason === 'RETURN' ? Math.abs(raw) : raw;

  const medicine = await prisma.medicine.findFirst({ where: { id: params.id, clinicId: cid }, select: { id: true } });
  if (!medicine) return bad('الدواء غير موجود', 404);

  // A delivery carries the date its boxes expire. Without it the medicine keeps
  // an old date and either refuses good stock or — worse — counts expired boxes
  // as sellable, so a purchase without one is not a purchase.
  if (reason === 'PURCHASE') {
    const raw = body.expiryDate ? new Date(String(body.expiryDate)) : null;
    if (!raw || Number.isNaN(raw.getTime())) {
      return bad('استلام دفعة يلزم أن يكون معه تاريخ الصلاحية المطبوع على العلبة');
    }
    try {
      const result = await receiveBatch({
        clinicId: cid,
        medicineId: params.id,
        qty: Math.abs(Number(body.qty ?? body.delta) || 0),
        expiryDate: raw,
        note: body.note || null,
        userId: session.userId,
      });
      return ok(result);
    } catch (e) {
      if (e instanceof StockError) return bad(e.message, e.code === 'NOT_FOUND' ? 404 : 400);
      throw e;
    }
  }

  try {
    const result = await prisma.$transaction(tx => applyStock(tx, {
      clinicId: cid,
      medicineId: params.id,
      delta,
      reason: reason as 'PURCHASE' | 'ADJUSTMENT' | 'EXPIRED' | 'DAMAGE' | 'RETURN',
      note: body.note || null,
      userId: session.userId,
    }));
    return ok(result);
  } catch (e) {
    if (e instanceof StockError) return bad(e.message, e.code === 'NOT_FOUND' ? 404 : 400);
    throw e;
  }
}
