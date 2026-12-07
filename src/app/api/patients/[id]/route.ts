import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED, softDeletePatient } from '@/lib/soft-delete';
import { changedFields, pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { ASSISTANT_DELETE_MESSAGE, canDelete } from '@/lib/permissions';
import { buildPatientWrite } from '@/lib/patient-search';

/** Patient ownership is re-checked on every mutation (never trust the id alone). */
/** The full medical file: visits, prescriptions, labs, imaging. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const patient = await prisma.patient.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
    include: {
      appointments: {
        where: { deletedAt: null },
        orderBy: { date: 'desc' },
        include: { doctor: { select: { name: true, specialty: true } } },
      },
      prescriptions: {
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        include: { doctor: { select: { name: true } } },
      },
      invoices: { where: { deletedAt: null }, orderBy: { issuedAt: 'desc' } },
      visitNotes: {
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        include: { doctor: { select: { name: true, specialty: true } } },
        take: 100,
      },
      vitals: { where: { deletedAt: null }, orderBy: { measuredAt: 'desc' }, take: 200 },
    },
  });
  if (!patient) return bad('المريض غير موجود', 404);

  const attachments = await prisma.medicalAttachment.findMany({
    where: { patientId: params.id, ...NOT_DELETED },
    select: { id: true, kind: true, name: true, mimeType: true, notes: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  return ok({
    patient: {
      id: patient.id, name: patient.name, phone: patient.phone, email: patient.email,
      gender: patient.gender, birthDate: patient.birthDate, address: patient.address,
      notes: patient.notes, nationalId: patient.nationalId, createdAt: patient.createdAt,
    },
    visitNotes: patient.visitNotes,
    vitals: patient.vitals,
    visits: patient.appointments,
    prescriptions: patient.prescriptions,
    invoices: patient.invoices,
    attachments,
  });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.patient.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
  });
  if (!existing) return bad('المريض غير موجود', 404);
  const body = await req.json().catch(() => ({}));
  const write = buildPatientWrite(body, { partial: true });
  if (!write.ok) return bad(write.error);

  const nationalId = write.data.nationalId as string | null | undefined;
  if (nationalId) {
    const clash = await prisma.patient.findFirst({
      where: { clinicId: session.clinicId!, nationalId, deletedAt: null, NOT: { id: params.id } },
      select: { id: true, name: true },
    });
    if (clash) return bad(`الرقم القومي مسجل بالفعل للمريض: ${clash.name}`);
  }

  const patient = await prisma.patient.update({
    where: { id: params.id },
    data: write.data as never,
  });

  const diff = changedFields(
    pickAuditFields('Patient', existing as unknown as Record<string, unknown>),
    pickAuditFields('Patient', patient as unknown as Record<string, unknown>),
  );
  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'Patient',
    entityId: patient.id,
    patientId: patient.id,
    before: diff.before,
    after: {
      ...diff.after,
      ...(write.checksumOk === undefined ? {} : { nationalIdChecksumOk: write.checksumOk }),
    },
    ...requestMeta(req),
  });

  return ok({ ...patient, warnings: write.warnings });
}

/** Soft delete: the record and its rows are hidden and restorable, never destroyed. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!canDelete(session.role, 'patient')) return bad(ASSISTANT_DELETE_MESSAGE, 403);

  const existing = await prisma.patient.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
  });
  if (!existing) return bad('المريض غير موجود', 404);

  const result = await prisma.$transaction(tx => softDeletePatient(tx, params.id, session.userId));

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'DELETE',
    entity: 'Patient',
    entityId: existing.id,
    patientId: existing.id,
    before: pickAuditFields('Patient', existing as unknown as Record<string, unknown>),
    after: { deletedAt: result.deletedAt, relatedRows: result.counts },
    ...requestMeta(req),
  });

  return ok({ done: true, softDeleted: true, deletedAt: result.deletedAt, related: result.counts });
}
