import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export async function DELETE(_req: NextRequest, { params }: { params: { id: string; timeOffId: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يعدل الإجازات', 403);
  const row = await prisma.doctorTimeOff.findFirst({
    where: { id: params.timeOffId, doctorId: params.id, clinicId: session.clinicId! },
  });
  if (!row) return bad('الإجازة غير موجودة', 404);
  await prisma.doctorTimeOff.delete({ where: { id: row.id } });
  return ok({ done: true });
}
