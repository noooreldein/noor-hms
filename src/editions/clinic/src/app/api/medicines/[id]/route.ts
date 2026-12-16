import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, minorFromBody, ok } from '@/lib/api';

async function owned(id: string, clinicId: string) {
  return prisma.medicine.findFirst({ where: { id, clinicId } });
}

/**
 * Rename, reprice, re-categorise, set the low-stock line or the expiry date.
 * The shelf count is deliberately not writable here: it only moves through
 * /api/medicines/[id]/stock or a dispense, so every count has a reason behind
 * it and nothing can quietly overwrite the history.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!(await owned(params.id, session.clinicId!))) return bad('الدواء غير موجود', 404);
  const body = await req.json().catch(() => ({}));
  if (body.expiryDate !== undefined) {
    return bad('تاريخ الصلاحية بيتغير باستلام دفعة (اللي بيشطب المنتهي الأول) أو بشطب — مش من التعديل');
  }

  if (body.stock != null) {
    return bad('المخزون بيتحرك من شاشة استلام/تسوية المخزون أو من الصرف — مش من هنا');
  }

  const price = minorFromBody(body, 'priceMinor', 'price');
  if (!price.ok) return bad(price.error);

  const medicine = await prisma.medicine.update({
    where: { id: params.id },
    data: {
      ...(body.name != null && { name: body.name }),
      ...(body.category != null && { category: body.category }),
      ...((body.price != null || body.priceMinor != null) && { priceMinor: price.minor }),
      ...(body.minStock != null && { minStock: Number(body.minStock) || 0 }),
      // The expiry date moves only with a delivery (or a write-off): handled above.
    },
  });
  return ok(medicine);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!(await owned(params.id, session.clinicId!))) return bad('الدواء غير موجود', 404);
  const dispensed = await prisma.dispenseLine.count({ where: { medicineId: params.id } });
  if (dispensed > 0) {
    return bad('الدواء اتصرف قبل كده — سجله محفوظ، صفّر المخزون بدل الحذف');
  }
  await prisma.medicine.delete({ where: { id: params.id } });
  return ok({ done: true });
}
