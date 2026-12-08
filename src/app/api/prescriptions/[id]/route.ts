import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { ASSISTANT_DELETE_MESSAGE, canDelete } from '@/lib/permissions';

/** Soft delete a prescription: hidden from the file, recoverable, audited. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!canDelete(session.role, 'prescription')) return bad(ASSISTANT_DELETE_MESSAGE, 403);

  const existing = await prisma.prescription.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
  });
  if (!existing) return bad('الروشتة غير موجودة', 404);

  const now = new Date();
  await prisma.prescription.update({ where: { id: params.id }, data: { deletedAt: now } });

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'DELETE',
    entity: 'Prescription',
    entityId: existing.id,
    patientId: existing.patientId,
    before: pickAuditFields('Prescription', existing as unknown as Record<string, unknown>),
    after: { deletedAt: now },
    ...requestMeta(req),
  });

  return ok({ done: true });
}
