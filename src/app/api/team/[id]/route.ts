import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role !== 'OWNER') return bad('فقط المالك يمكنه إزالة أعضاء', 403);
  if (params.id === session.userId) return bad('لا يمكنك إزالة نفسك');
  const member = await prisma.user.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, role: { not: 'OWNER' }, deletedAt: null },
  });
  if (!member) return bad('العضو غير موجود', 404);
  // Keep the row for the audit trail, and bump the session version so every
  // token already issued to this member stops working on its next request.
  await prisma.user.update({
    where: { id: params.id },
    data: { deletedAt: new Date(), sessionVersion: { increment: 1 } },
  });
  return ok({ done: true });
}
