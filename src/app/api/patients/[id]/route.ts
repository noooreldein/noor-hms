import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

/** Patient ownership is re-checked on every mutation (never trust the id alone). */
/** The full medical file: visits, prescriptions, labs, imaging. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const patient = await prisma.patient.findFirst({
    where: { id: params.id, clinicId: session.clinicId! },
    include: {
      appointments: {
        orderBy: { date: 'desc' },
        include: { doctor: { select: { name: true, specialty: true } } },
      },
      prescriptions: {
        orderBy: { createdAt: 'desc' },
        include: { doctor: { select: { name: true } } },
      },
      invoices: { orderBy: { issuedAt: 'desc' } },
    },
  });
  if (!patient) return bad('المريض غير موجود', 404);

  const attachments = await prisma.medicalAttachment.findMany({
    where: { patientId: params.id },
    select: { id: true, kind: true, name: true, mimeType: true, notes: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  return ok({
    patient: {
      id: patient.id, name: patient.name, phone: patient.phone, email: patient.email,
      gender: patient.gender, birthDate: patient.birthDate, address: patient.address,
      notes: patient.notes, createdAt: patient.createdAt,
    },
    visits: patient.appointments,
    prescriptions: patient.prescriptions,
    invoices: patient.invoices,
    attachments,
  });
}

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
