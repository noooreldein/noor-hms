import { NextRequest } from 'next/server';
import { randomBytes } from 'crypto';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { queueAhead, sendWhatsApp, waConnected } from '@/lib/whatsapp';
import { NOT_DELETED } from '@/lib/soft-delete';
import { changedFields, pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { checkSlot } from '@/lib/scheduling-service';
import {
  SLOT_TAKEN_MESSAGE, SLOT_UNAVAILABLE_MESSAGE, SLOTS_NOT_CONFIGURED_MESSAGE, isOverlapViolation,
} from '@/lib/appointment-conflict';
import { doctorName } from '@/lib/format';

/**
 * Update an appointment. A new `date` is a reschedule and goes through the same
 * slot validation as a new booking; the database constraint still arbitrates.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.appointment.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
  });
  if (!existing) return bad('الموعد غير موجود', 404);
  const body = await req.json().catch(() => ({}));

  let newStart = existing.date;
  let newEnd = existing.endsAt;
  if (body.date != null) {
    const start = new Date(body.date);
    if (Number.isNaN(start.getTime())) return bad('تاريخ غير صالح');
    const slot = await checkSlot({
      clinicId: session.clinicId!, doctorId: existing.doctorId, start,
      serviceId: body.serviceId ?? existing.serviceId,
      excludeAppointmentId: existing.id,
    });
    if (!slot.ok) {
      if (slot.reason === 'not-configured') return bad(SLOTS_NOT_CONFIGURED_MESSAGE, 409);
    if (slot.reason === 'not-a-slot') {
        return Response.json({ error: SLOT_UNAVAILABLE_MESSAGE, availableSlots: slot.slots }, { status: 409 });
      }
      return bad('الطبيب غير موجود', 404);
    }
    newStart = slot.start;
    newEnd = slot.end;
  }

  let appointment;
  try {
    appointment = await prisma.appointment.update({
      where: { id: params.id },
      data: {
        ...(body.date != null && { date: newStart, endsAt: newEnd }),
        ...(body.serviceId !== undefined && { serviceId: body.serviceId || null }),
        ...(body.status != null && { status: body.status }),
        ...(body.notes !== undefined && { notes: body.notes || null }),
      },
    });
  } catch (error) {
    if (isOverlapViolation(error)) return bad(SLOT_TAKEN_MESSAGE, 409);
    throw error;
  }

  // A cancelled visit that already has an invoice does not take the invoice with it: the
  // money decision is the desk's, made explicitly, so the invoice is stamped as needing one.
  // Nothing here touches a payment or a balance.
  if (body.status === 'CANCELLED' && existing.status !== 'CANCELLED') {
    const invoice = await prisma.invoice.findFirst({
      where: { appointmentId: appointment.id, clinicId: session.clinicId!, ...NOT_DELETED },
      select: { id: true },
    });
    if (invoice) {
      await prisma.invoice.update({
        where: { id: invoice.id },
        data: { visitCancelledAt: new Date() },
      });
      await recordAudit({
        clinicId: session.clinicId!,
        actor: userActor(session),
        action: 'UPDATE',
        entity: 'Invoice',
        entityId: invoice.id,
        patientId: appointment.patientId,
        before: { visitCancelledAt: null } as never,
        after: { visitCancelledAt: new Date() } as never,
        ...requestMeta(req),
      });
    }
  }

  const diff = changedFields(
    pickAuditFields('Appointment', existing as unknown as Record<string, unknown>),
    pickAuditFields('Appointment', appointment as unknown as Record<string, unknown>),
  );
  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'Appointment',
    entityId: appointment.id,
    patientId: appointment.patientId,
    before: diff.before,
    after: diff.after,
    ...requestMeta(req),
  });

  // ===== automatic WhatsApp notifications =====
  if (body.status && (await waConnected(session.clinicId!))) {
    const full = await prisma.appointment.findUnique({
      where: { id: appointment.id },
      include: { patient: true, doctor: true },
    });
    if (!full) return ok(appointment);
    const baseUrl = new URL(req.url).origin;

    // visit completed → review link to the patient
    if (body.status === 'COMPLETED') {
      const token = full.reviewToken ?? randomBytes(12).toString('hex');
      await prisma.appointment.update({ where: { id: full.id }, data: { reviewToken: token } });
      await sendWhatsApp(session.clinicId!, full.patient.phone, 'REVIEW_LINK',
        `شكراً لزيارتك ${doctorName(full.doctor.name)} 🌟
` +
        `تقييمك يساعد غيرك: ${baseUrl}/review/${token}`);
    }

    // a status change shifts the queue → alert the next waiting patients
    if (['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(body.status)) {
      const sameDay = await prisma.appointment.findMany({
        where: {
          doctorId: full.doctorId, status: 'SCHEDULED', deletedAt: null,
          date: {
            gte: new Date(new Date(full.date).setHours(0, 0, 0, 0)),
            lte: new Date(new Date(full.date).setHours(23, 59, 59, 999)),
          },
        },
        include: { patient: true },
        orderBy: [{ date: 'asc' }, { id: 'asc' }],
      });

      // notify patients with exactly 2 ahead ("متبقي 2") and the next one up ("دورك الآن")
      for (const appt of sameDay) {
        const { ahead } = await queueAhead(appt);
        if (ahead === 2 || ahead === 0) {
          // dedupe: one alert per appointment per threshold
          const already = await prisma.whatsAppLog.findFirst({
            where: { clinicId: session.clinicId!, ref: `queue:${appt.id}:${ahead}` },
          });
          if (already) continue;
          const msg = ahead === 0
            ? `دورك الآن مع ${doctorName(full.doctor.name)} — تفضل بالدخول 🩺`
            : `تنبيه الطابور: قدامك مريضين بس مع ${doctorName(full.doctor.name)} — جهز نفسك 👀`;
          await sendWhatsApp(session.clinicId!, appt.patient.phone, 'QUEUE', msg,
            `queue:${appt.id}:${ahead}`);
        }
      }
    }
  }

  return ok(appointment);
}

/** Soft delete: the visit leaves the schedule but stays in the record and the audit trail. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.appointment.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
  });
  if (!existing) return bad('الموعد غير موجود', 404);

  const now = new Date();
  await prisma.appointment.update({ where: { id: params.id }, data: { deletedAt: now } });

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'DELETE',
    entity: 'Appointment',
    entityId: existing.id,
    patientId: existing.patientId,
    before: pickAuditFields('Appointment', existing as unknown as Record<string, unknown>),
    after: { deletedAt: now },
    ...requestMeta(req),
  });

  return ok({ done: true });
}
