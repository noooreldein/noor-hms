import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, minorFromBody, ok } from '@/lib/api';

async function owned(id: string, clinicId: string) {
  return prisma.medicine.findFirst({ where: { id, clinicId } });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!(await owned(params.id, session.clinicId!))) return bad('الدواء غير موجود', 404);
  const body = await req.json().catch(() => ({}));
  const price = minorFromBody(body, 'priceMinor', 'price');
  if (!price.ok) return bad(price.error);
  const medicine = await prisma.medicine.update({
    where: { id: params.id },
    data: {
      ...(body.name != null && { name: body.name }),
      ...(body.category != null && { category: body.category }),
      ...((body.price != null || body.priceMinor != null) && { priceMinor: price.minor }),
      ...(body.stock != null && { stock: Number(body.stock) || 0 }),
      ...(body.minStock != null && { minStock: Number(body.minStock) || 0 }),
    },
  });
  return ok(medicine);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!(await owned(params.id, session.clinicId!))) return bad('الدواء غير موجود', 404);
  await prisma.medicine.delete({ where: { id: params.id } });
  return ok({ done: true });
}
