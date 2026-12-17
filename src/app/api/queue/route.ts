import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { buildQueue } from '@/lib/queue';
import { getClinicTimezone } from '@/lib/scheduling-service';
import { dateKeyInZone, formatInZone, zonedWallClockToUtc } from '@/lib/time';

/** Live queue for one doctor: who is here now, in arrival order. */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const doctorId = req.nextUrl.searchParams.get('doctorId');
  if (!doctorId) return bad('اختر الطبيب');

  const timeZone = await getClinicTimezone(cid);
  const dayStart = zonedWallClockToUtc(dateKeyInZone(new Date(), timeZone), 0, timeZone);

  const [doctor, rows] = await Promise.all([
    prisma.doctor.findFirst({ where: { id: doctorId, clinicId: cid }, select: { id: true, name: true } }),
    prisma.appointment.findMany({
      where: {
        clinicId: cid, doctorId, ...NOT_DELETED,
        date: { gte: new Date(dayStart.getTime() - 12 * 3600 * 1000), lt: new Date(dayStart.getTime() + 36 * 3600 * 1000) },
      },
      include: { patient: { select: { id: true, name: true } } },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
    }),
  ]);
  if (!doctor) return bad('الطبيب غير موجود', 404);

  const queue = buildQueue(rows.map(a => ({
    id: a.id, patientId: a.patientId, patientName: a.patient.name, doctorId: a.doctorId,
    date: a.date, status: a.status, checkedInAt: a.checkedInAt, isWalkIn: a.isWalkIn,
    queueRank: a.queueRank, queueMovedBy: a.queueMovedBy, queueMoveReason: a.queueMoveReason, queueMovedAt: a.queueMovedAt,
  })));

  // Booked and not arrived is one state, not two: «متأخر عن ميعاده». A slot
  // that passed is the normal case in a clinic where people arrive late, and
  // marking it a failure would be wrong most of the time. A patient becomes
  // «مش جاي» only when a person closes the doctor's day, and that is the only
  // thing that creates it — not a timer, not midnight, not a job guessing.
  const dayEnd = dayStart.getTime() + 24 * 3600 * 1000;
  const todaysRows = rows.filter(a => a.date.getTime() >= dayStart.getTime() && a.date.getTime() < dayEnd);
  const late = todaysRows
    .filter(a => a.status === 'SCHEDULED' && !a.checkedInAt)
    .map(a => ({
      appointmentId: a.id,
      patient: a.patient.name,
      scheduledFor: formatInZone(a.date, timeZone, { timeStyle: 'short' }),
      slotPassed: Date.now() > a.date.getTime(),
    }));
  const noShows = todaysRows
    .filter(a => a.status === 'NO_SHOW')
    .map(a => ({
      appointmentId: a.id,
      patient: a.patient.name,
      scheduledFor: formatInZone(a.date, timeZone, { timeStyle: 'short' }),
    }));

  // today's reorders, oldest first: the day view lists them so a nine o'clock
  // and a ten o'clock change read as two moves, not as the last state
  const moves = await prisma.queueMove.findMany({
    where: { clinicId: cid, doctorId, dayKey: dateKeyInZone(new Date(), timeZone) },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true, patientName: true, movedByName: true, reason: true,
      fromPosition: true, toPosition: true, createdAt: true, beforeOrder: true, afterOrder: true,
    },
  });

  const dayCloses = await prisma.queueDayClose.findMany({
    where: { clinicId: cid, doctorId, dayKey: dateKeyInZone(new Date(), timeZone) },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const dayClose = dayCloses[dayCloses.length - 1] ?? null;

  return ok({
    timezone: timeZone,
    moves: moves.map(m => ({
      ...m,
      atLabel: formatInZone(m.createdAt, timeZone, { timeStyle: 'short' }),
    })),
    doctor: doctor.name,
    queue: queue.map(q => ({
      ...q,
      checkedInLabel: formatInZone(q.checkedInAt, timeZone, { timeStyle: 'short' }),
      movedAtLabel: q.movedAt ? formatInZone(q.movedAt, timeZone, { timeStyle: 'short' }) : null,
      scheduledLabel: formatInZone(q.scheduledFor, timeZone, { timeStyle: 'short' }),
    })),
    waitingToArrive: late,
    noShows,
    dayClosedAt: dayClose?.createdAt ?? null,
    dayClosedBy: dayClose?.closedByName ?? null,
    dayCloses: dayCloses.filter(c => c.noShowCount > 0).map(c => ({
      at: formatInZone(c.createdAt, timeZone, { timeStyle: 'short' }),
      by: c.closedByName,
      noShowCount: c.noShowCount,
    })),
    servingNow: queue[0] ?? null,
  });
}
