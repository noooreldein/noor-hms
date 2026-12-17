import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { buildQueue } from '@/lib/queue';
import { getClinicTimezone } from '@/lib/scheduling-service';
import { dateKeyInZone, zonedWallClockToUtc } from '@/lib/time';

/**
 * Move a patient up or down the live queue.
 *
 * The desk can reorder — an emergency, an elderly patient, someone who stepped
 * out — but never silently: a reason is required and it is stored on the row
 * with the name of whoever moved it, so the patient who watched someone go
 * ahead of them has an answer, and the next receptionist does not re-sort the
 * queue by hand to undo an unexplained change.
 *
 * The swap is written as explicit ranks for the whole queue, so the order is
 * one list everyone reads, not two sources of truth.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => ({}));
  const appointmentId = String(body.appointmentId ?? '');
  const direction = String(body.direction ?? '');
  const reason = String(body.reason ?? '').trim();
  if (!appointmentId) return bad('اختر المريض');
  if (direction !== 'up' && direction !== 'down') return bad('اتجاه غير صالح');
  if (reason.length < 3) return bad('اكتب سبب تغيير الترتيب — الطابور من غير سبب بيظلم حد');

  const target = await prisma.appointment.findFirst({
    where: { id: appointmentId, clinicId: cid, ...NOT_DELETED },
    select: { id: true, doctorId: true },
  });
  if (!target) return bad('الموعد غير موجود', 404);

  const timeZone = await getClinicTimezone(cid);
  const dayStart = zonedWallClockToUtc(dateKeyInZone(new Date(), timeZone), 0, timeZone);
  const rows = await prisma.appointment.findMany({
    where: {
      clinicId: cid, doctorId: target.doctorId, ...NOT_DELETED,
      date: { gte: new Date(dayStart.getTime() - 12 * 3600 * 1000), lt: new Date(dayStart.getTime() + 36 * 3600 * 1000) },
    },
    include: { patient: { select: { id: true, name: true } } },
  });

  const queue = buildQueue(rows.map(a => ({
    id: a.id, patientId: a.patientId, patientName: a.patient.name, doctorId: a.doctorId,
    date: a.date, status: a.status, checkedInAt: a.checkedInAt, isWalkIn: a.isWalkIn,
    queueRank: a.queueRank, queueMovedBy: a.queueMovedBy, queueMoveReason: a.queueMoveReason,
  })));

  const index = queue.findIndex(q => q.appointmentId === appointmentId);
  if (index < 0) return bad('المريض ليس في الطابور — الطابور للحاضرين فقط', 409);
  const swapWith = direction === 'up' ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= queue.length) {
    return bad(direction === 'up' ? 'هو أول واحد في الطابور' : 'هو آخر واحد في الطابور', 409);
  }

  const ordered = [...queue];
  [ordered[index], ordered[swapWith]] = [ordered[swapWith], ordered[index]];

  const me = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  const movedBy = me?.name ?? 'الاستقبال';
  const movedPatient = queue[index].patientName;
  const orderOf = (rows: typeof queue) =>
    rows.map((r, i) => ({ appointmentId: r.appointmentId, patientName: r.patientName, position: i + 1 }));

  await prisma.$transaction(async tx => {
    for (let i = 0; i < ordered.length; i += 1) {
      await tx.appointment.update({ where: { id: ordered[i].appointmentId }, data: { queueRank: i } });
    }
    await tx.appointment.update({
      where: { id: appointmentId },
      data: { queueMovedBy: movedBy, queueMoveReason: reason, queueMovedAt: new Date() },
    });
    // the move itself, with the queue either side of it: never an edit, always
    // another row, so an undo reads as a second move by whoever did it
    await tx.queueMove.create({
      data: {
        clinicId: cid,
        doctorId: target.doctorId,
        dayKey: dateKeyInZone(new Date(), timeZone),
        appointmentId,
        patientName: movedPatient,
        movedById: session.userId,
        movedByName: movedBy,
        reason,
        fromPosition: index + 1,
        toPosition: swapWith + 1,
        beforeOrder: orderOf(queue),
        afterOrder: orderOf(ordered),
      },
    });
  });

  return ok({
    moved: { appointmentId, position: swapWith + 1, movedBy, reason },
    queue: ordered.map((q, i) => ({ ...q, position: i + 1 })),
  });
}
