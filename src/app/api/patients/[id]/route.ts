import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

/** Patient ownership is re-checked on every mutation (never trust the id alone). */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.patient.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!existing) return bad('المريض غير موجود', 404);
  const body = await req.json().catch(() => ({}));
  const patient = await prisma.patient.update({
    where: { id: params.id },
    data: {
      ...(body.name != null && { name: body.name }),
      ...(body.phone != null && { phone: body.phone }),
      ...(body.email !== undefined && { email: body.email || null }),
      ...(body.gender !== undefined && { gender: body.gender || null }),
      ...(body.address !== undefined && { address: body.address || null }),
      ...(body.notes !== undefined && { notes: body.notes || null }),
      ...(body.birthDate !== undefined && { birthDate: body.birthDate ? new Date(body.birthDate) : null }),
    },
  });
  return ok(patient);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.patient.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!existing) return bad('المريض غير موجود', 404);
  await prisma.patient.delete({ where: { id: params.id } });
  return ok({ done: true });
}
