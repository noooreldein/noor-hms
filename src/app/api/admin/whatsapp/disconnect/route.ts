import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export async function POST() {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role !== 'OWNER') return bad('فقط المالك يمكنه فصل الواتساب', 403);
  await prisma.clinic.update({
    where: { id: session.clinicId! },
    data: { waPhone: null, waConnectedAt: null, waCodeHash: null, waCodeExp: null },
  });
  return ok({ connected: false });
}
