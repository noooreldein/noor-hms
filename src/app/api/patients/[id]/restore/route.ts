import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { restorePatient } from '@/lib/soft-delete';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';
import { ASSISTANT_DELETE_MESSAGE, canDelete } from '@/lib/permissions';

/** Undo a soft delete: the patient and exactly the rows removed with it come back. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!canDelete(session.role, 'patient')) return bad(ASSISTANT_DELETE_MESSAGE, 403);

  const existing = await prisma.patient.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, deletedAt: { not: null } },
  });
  if (!existing) return bad('لا يوجد سجل محذوف بهذا الرقم', 404);

  const result = await prisma.$transaction(tx => restorePatient(tx, existing));

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'RESTORE',
    entity: 'Patient',
    entityId: existing.id,
    patientId: existing.id,
    before: { deletedAt: existing.deletedAt },
    after: { deletedAt: null, relatedRows: result.counts },
    ...requestMeta(req),
  });

  return ok({ done: true, restored: result.counts });
}
