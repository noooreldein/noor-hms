import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { buildQueue } from '@/lib/queue';
import { getClinicTimezone } from '@/lib/scheduling-service';
import { dateKeyInZone, zonedWallClockToUtc } from '@/lib/time';

/** Reception marks that the patient actually arrived: that is what queues them. */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const appointment = await prisma.appointment.findFirst({
    where: { id: params.id, clinicId: cid, ...NOT_DELETED },
  });
  if (!appointment) return bad('الموعد غير موجود', 404);
  if (appointment.status === 'CANCELLED') return bad('الموعد ملغي', 400);

  const checkedInAt = appointment.checkedInAt ?? new Date();
  if (!appointment.checkedInAt) {
    // a patient who turns up after being marked «مش جاي» goes back into the
    // queue at the end, and the no-show is undone as its own fact — the record
    // keeps both, because the desk may be asked months later what happened
    const undoNoShow = appointment.status === 'NO_SHOW';
    await prisma.appointment.update({
      where: { id: appointment.id },
      data: {
        checkedInAt,
        ...(undoNoShow ? { status: 'SCHEDULED', noShowUndoneAt: new Date() } : {}),
      },
    });
  }

  const timeZone = await getClinicTimezone(cid);
  // the queue belongs to the day the visit is for, not the day the clock says
  const dayStart = zonedWallClockToUtc(dateKeyInZone(appointment.date, timeZone), 0, timeZone);
  const todays = await prisma.appointment.findMany({
    where: {
      clinicId: cid, doctorId: appointment.doctorId, ...NOT_DELETED,
      checkedInAt: { not: null },
      status: 'SCHEDULED',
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
    done: true,
    checkedInAt,
    position: queue.find(q => q.appointmentId === appointment.id)?.position ?? null,
    waiting: queue.length,
  });
}
