import { NextRequest } from 'next/server';
import { bad, ok } from '@/lib/api';
import { prisma } from '@/lib/db';
import { requireDoctor } from '@/lib/doctor-auth';
import { doctorOrder } from '@/lib/lab/doctor-portal';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireDoctor();
  if (error) return error;
  const order = await doctorOrder(session.clinicId!, session.doctorId, params.id);
  // an order that is not this doctor's is not "forbidden": it does not exist for them
  if (!order) return bad('الطلب غير موجود', 404);
  const clinic = await prisma.clinic.findUnique({ where: { id: session.clinicId! }, select: { numeralStyle: true } });
  return ok({ ...order, numeralStyle: clinic?.numeralStyle ?? 'LATIN' });
}
