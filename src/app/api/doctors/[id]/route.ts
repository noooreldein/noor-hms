import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, minorFromBody, ok } from '@/lib/api';

async function owned(id: string, clinicId: string) {
  return prisma.doctor.findFirst({ where: { id, clinicId } });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!(await owned(params.id, session.clinicId!))) return bad('الطبيب غير موجود', 404);
  const body = await req.json().catch(() => ({}));
  const fee = minorFromBody(body, 'feeMinor', 'fee');
  if (!fee.ok) return bad(fee.error);
  const doctor = await prisma.doctor.update({
    where: { id: params.id },
    data: {
      ...(body.name != null && { name: body.name }),
      ...(body.specialty != null && { specialty: body.specialty }),
      ...(body.phone !== undefined && { phone: body.phone || null }),
      ...((body.fee != null || body.feeMinor != null) && { feeMinor: fee.minor }),
      ...(body.slotMinutes != null && { slotMinutes: Math.min(480, Math.max(5, Number(body.slotMinutes) || 20)) }),
    },
  });
  return ok(doctor);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!(await owned(params.id, session.clinicId!))) return bad('الطبيب غير موجود', 404);
  await prisma.doctor.delete({ where: { id: params.id } });
  return ok({ done: true });
}
