import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { bad, ok } from '@/lib/api';
import { changedFields, patientActor, pickAuditFields, recordAudit, requestMeta } from '@/lib/audit';

/** Cancel my own appointment (ownership re-verified). */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requirePatient();
  if (error) return error;
  const appt = await prisma.appointment.findFirst({
    where: { id: params.id, deletedAt: null, patient: { patientUserId: session.userId, deletedAt: null } },
  });
  if (!appt) return bad('الموعد غير موجود', 404);
  if (appt.status !== 'SCHEDULED') return bad('لا يمكن تعديل موعد منتهي');
  const updated = await prisma.appointment.update({
    where: { id: params.id }, data: { status: 'CANCELLED' },
  });

  const diff = changedFields(
    pickAuditFields('Appointment', appt as unknown as Record<string, unknown>),
    pickAuditFields('Appointment', updated as unknown as Record<string, unknown>),
  );
  await recordAudit({
    clinicId: appt.clinicId,
    actor: patientActor({ userId: session.userId, email: session.email }),
    action: 'UPDATE',
    entity: 'Appointment',
    entityId: updated.id,
    patientId: updated.patientId,
    before: diff.before,
    after: diff.after,
    ...requestMeta(req),
  });

  return ok(updated);
}
