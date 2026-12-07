import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { bad, ok } from '@/lib/api';
import { changedFields, patientActor, pickAuditFields, recordAudit, requestMeta } from '@/lib/audit';
import { checkSlot } from '@/lib/scheduling-service';
import {
  SLOT_TAKEN_MESSAGE, SLOT_UNAVAILABLE_MESSAGE, SLOTS_NOT_CONFIGURED_MESSAGE, isOverlapViolation,
} from '@/lib/appointment-conflict';

/**
 * Reschedule or cancel my own appointment (ownership re-verified).
 *
 * `{ date }` moves it through the same slot rules as a new booking; anything
 * else cancels it, which frees the slot immediately because the overlap
 * constraint only covers active appointments.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requirePatient();
  if (error) return error;
  const appt = await prisma.appointment.findFirst({
    where: { id: params.id, deletedAt: null, patient: { patientUserId: session.userId, deletedAt: null } },
  });
  if (!appt) return bad('الموعد غير موجود', 404);
  if (appt.status !== 'SCHEDULED') return bad('لا يمكن تعديل موعد منتهي');

  const body = await req.json().catch(() => ({}));
  const wantsReschedule = body?.date != null;

  let start = appt.date;
  let end = appt.endsAt;
  if (wantsReschedule) {
    const requested = new Date(body.date);
    if (Number.isNaN(requested.getTime())) return bad('تاريخ غير صالح');
    const slot = await checkSlot({
      clinicId: appt.clinicId, doctorId: appt.doctorId, start: requested,
      serviceId: appt.serviceId, excludeAppointmentId: appt.id,
    });
    if (!slot.ok) {
      if (slot.reason === 'not-configured') return bad(SLOTS_NOT_CONFIGURED_MESSAGE, 409);
    if (slot.reason === 'not-a-slot') {
        return Response.json({ error: SLOT_UNAVAILABLE_MESSAGE, availableSlots: slot.slots }, { status: 409 });
      }
      return bad('الطبيب غير موجود', 404);
    }
    start = slot.start;
    end = slot.end;
  }

  let updated;
  try {
    updated = await prisma.appointment.update({
      where: { id: appt.id },
      data: wantsReschedule ? { date: start, endsAt: end } : { status: 'CANCELLED' },
    });
  } catch (error) {
    if (isOverlapViolation(error)) return bad(SLOT_TAKEN_MESSAGE, 409);
    throw error;
  }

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
