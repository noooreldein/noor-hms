import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يحذف خدمات', 403);
  const service = await prisma.service.findFirst({
    where: { id: params.id, clinicId: session.clinicId! },
  });
  if (!service) return bad('الخدمة غير موجودة', 404);
  await prisma.service.delete({ where: { id: service.id } });
  return ok({ done: true });
}
