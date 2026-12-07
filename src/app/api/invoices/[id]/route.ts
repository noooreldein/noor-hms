import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { changedFields, pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { ASSISTANT_DELETE_MESSAGE, canDelete } from '@/lib/permissions';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.invoice.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
  });
  if (!existing) return bad('الفاتورة غير موجودة', 404);
  const body = await req.json().catch(() => ({}));
  const invoice = await prisma.invoice.update({
    where: { id: params.id },
    data: { ...(body.status != null && { status: body.status }) },
  });

  const diff = changedFields(
    pickAuditFields('Invoice', existing as unknown as Record<string, unknown>),
    pickAuditFields('Invoice', invoice as unknown as Record<string, unknown>),
  );
  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'Invoice',
    entityId: invoice.id,
    patientId: invoice.patientId,
    before: diff.before,
    after: diff.after,
    ...requestMeta(req),
  });

  return ok(invoice);
}

/** Soft delete: the invoice leaves the list but keeps its number and its history. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!canDelete(session.role, 'invoice')) return bad(ASSISTANT_DELETE_MESSAGE, 403);

  const existing = await prisma.invoice.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
  });
  if (!existing) return bad('الفاتورة غير موجودة', 404);

  const now = new Date();
  await prisma.invoice.update({ where: { id: params.id }, data: { deletedAt: now } });

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'DELETE',
    entity: 'Invoice',
    entityId: existing.id,
    patientId: existing.patientId,
    before: pickAuditFields('Invoice', existing as unknown as Record<string, unknown>),
    after: { deletedAt: now },
    ...requestMeta(req),
  });

  return ok({ done: true });
}
