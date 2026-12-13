import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { required } from '@/lib/validation';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { buildQueue } from '@/lib/queue';
import { endFrom, getClinicTimezone } from '@/lib/scheduling-service';
import { dateKeyInZone, zonedWallClockToUtc } from '@/lib/time';

/**
 * A walk-in: no booked slot, no availability check, but it takes a place in
 * the live queue from the moment it is registered.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const body = await req.json().catch(() => null);
  if (!body || !required(body.patientId) || !required(body.doctorId)) {
    return bad('المريض والطبيب مطلوبان');
  }

  const [patient, doctor] = await Promise.all([
    prisma.patient.findFirst({ where: { id: body.patientId, clinicId: cid, ...NOT_DELETED } }),
    prisma.doctor.findFirst({ where: { id: body.doctorId, clinicId: cid } }),
  ]);
  if (!patient || !doctor) return bad('مريض أو طبيب غير صالح');

  const now = new Date();
  const appointment = await prisma.appointment.create({
    data: {
      clinicId: cid, patientId: patient.id, doctorId: doctor.id,
      date: now, endsAt: endFrom(now, doctor.slotMinutes),
      isWalkIn: true, checkedInAt: now,
      status: 'SCHEDULED',
      reason: body.reason || 'زيارة بدون حجز',
    },
  });

  await recordAudit({
    clinicId: cid,
    actor: userActor(session),
    action: 'CREATE',
    entity: 'Appointment',
    entityId: appointment.id,
    patientId: appointment.patientId,
    after: { ...pickAuditFields('Appointment', appointment as unknown as Record<string, unknown>), isWalkIn: true },
    ...requestMeta(req),
  });

  const timeZone = await getClinicTimezone(cid);
  const dayStart = zonedWallClockToUtc(dateKeyInZone(now, timeZone), 0, timeZone);
  const todays = await prisma.appointment.findMany({
    where: {
      clinicId: cid, doctorId: doctor.id, ...NOT_DELETED,
      checkedInAt: { not: null }, status: 'SCHEDULED',
      date: { gte: new Date(dayStart.getTime() - 12 * 3600 * 1000), lt: new Date(dayStart.getTime() + 36 * 3600 * 1000) },
    },
    include: { patient: { select: { id: true, name: true } } },
  });
  const queue = buildQueue(todays.map(a => ({
    id: a.id, patientId: a.patientId, patientName: a.patient.name, doctorId: a.doctorId,
    date: a.date, status: a.status, checkedInAt: a.checkedInAt, isWalkIn: a.isWalkIn,
    queueRank: a.queueRank, queueMovedBy: a.queueMovedBy, queueMoveReason: a.queueMoveReason,
  })));

  return ok({
    id: appointment.id,
    position: queue.find(q => q.appointmentId === appointment.id)?.position ?? null,
  });
}
