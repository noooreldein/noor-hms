import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.appointment.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!existing) return bad('الموعد غير موجود', 404);
  const body = await req.json().catch(() => ({}));
  const appointment = await prisma.appointment.update({
    where: { id: params.id },
    data: {
      ...(body.status != null && { status: body.status }),
      ...(body.date != null && { date: new Date(body.date) }),
      ...(body.notes !== undefined && { notes: body.notes || null }),
    },
  });
  return ok(appointment);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.appointment.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!existing) return bad('الموعد غير موجود', 404);
  await prisma.appointment.delete({ where: { id: params.id } });
  return ok({ done: true });
}
