import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.prescription.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!existing) return bad('الروشتة غير موجودة', 404);
  await prisma.prescription.delete({ where: { id: params.id } });
  return ok({ done: true });
}
