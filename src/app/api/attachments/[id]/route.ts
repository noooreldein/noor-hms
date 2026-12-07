import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { requirePatient } from '@/lib/patient-auth';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { ASSISTANT_DELETE_MESSAGE, canDelete } from '@/lib/permissions';

/** Serve an attachment binary — to the clinic or the owning patient only. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const att = await prisma.medicalAttachment.findFirst({
    where: { id: params.id, ...NOT_DELETED },
    include: { patient: true },
  });
  if (!att || att.patient.deletedAt) return NextResponse.json({ error: 'غير موجود' }, { status: 404 });

  const clinic = (await requireSession()).session ?? null;
  const patient = (await requirePatient()).session ?? null;

  const clinicAllowed = clinic && att.patient.clinicId === clinic.clinicId;
  const patientAllowed = patient && att.patient.patientUserId === patient.userId;
  if (!clinicAllowed && !patientAllowed) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 403 });
  }

  const buf = Buffer.from(att.data, 'base64');
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': att.mimeType,
      'Content-Disposition': `inline; filename="${encodeURIComponent(att.name)}"`,
    },
  });
}

/** Soft delete an attachment: hidden from the file, recoverable, audited. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!canDelete(session.role, 'attachment')) return NextResponse.json({ error: ASSISTANT_DELETE_MESSAGE }, { status: 403 });

  const att = await prisma.medicalAttachment.findFirst({
    where: { id: params.id, ...NOT_DELETED },
    include: { patient: true },
  });
  if (!att || att.patient.clinicId !== session.clinicId) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 403 });
  }

  const now = new Date();
  await prisma.medicalAttachment.update({
    where: { id: att.id }, data: { deletedAt: now },
  });

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'DELETE',
    entity: 'MedicalAttachment',
    entityId: att.id,
    patientId: att.patientId,
    before: pickAuditFields('MedicalAttachment', {
      id: att.id, patientId: att.patientId, kind: att.kind, name: att.name,
      mimeType: att.mimeType, notes: att.notes, deletedAt: null,
    }),
    after: { deletedAt: now },
    ...requestMeta(req),
  });

  return NextResponse.json({ done: true });
}
