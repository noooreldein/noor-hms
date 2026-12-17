import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { ok } from '@/lib/api';
import { startOfDay } from '@/lib/dates';
import { buildQueue, patientsAhead } from '@/lib/queue';
import { getClinicTimezone } from '@/lib/scheduling-service';
import { fmtDate } from '@/lib/format';
import { dateKeyInZone, formatInZone, zonedWallClockToUtc } from '@/lib/time';
import { NOT_DELETED } from '@/lib/soft-delete';

const AVG_CONSULT_MIN = 20; // used only for a friendly wait estimate

/**
 * Live queue for the patient's next visit — by attendance, not by booking.
 *
 * The position only exists once the patient is checked in at the clinic:
 * people who booked and never arrived hold no place in the queue.
 */
export async function GET() {
  const { session, error } = await requirePatient();
  if (error) return error;

  const mine = await prisma.appointment.findFirst({
    where: {
      status: 'SCHEDULED',
      date: { gte: startOfDay() },
      deletedAt: null,
      patient: { patientUserId: session.userId, deletedAt: null },
    },
    orderBy: [{ date: 'asc' }, { id: 'asc' }],
    include: {
      doctor: { select: { name: true, specialty: true } },
      clinic: { select: { name: true, id: true } },
    },
  });

  if (!mine) return ok({ active: false });

  const timeZone = await getClinicTimezone(mine.clinicId);
  const dayStart = zonedWallClockToUtc(dateKeyInZone(mine.date, timeZone), 0, timeZone);
  const sameDay = await prisma.appointment.findMany({
    where: {
      doctorId: mine.doctorId, ...NOT_DELETED, status: 'SCHEDULED',
      date: { gte: new Date(dayStart.getTime() - 12 * 3600 * 1000), lt: new Date(dayStart.getTime() + 36 * 3600 * 1000) },
    },
    include: { patient: { select: { id: true, name: true } } },
    orderBy: [{ date: 'asc' }, { id: 'asc' }],
  });

  const queue = buildQueue(sameDay.map(a => ({
    id: a.id, patientId: a.patientId, patientName: a.patient.name, doctorId: a.doctorId,
    date: a.date, status: a.status, checkedInAt: a.checkedInAt, isWalkIn: a.isWalkIn,
    queueRank: a.queueRank, queueMovedBy: a.queueMovedBy, queueMoveReason: a.queueMoveReason,
  })));

  const ahead = patientsAhead(queue, mine.id);
  const checkedIn = !!mine.checkedInAt;

  return ok({
    active: true,
    appointment: {
      id: mine.id,
      date: mine.date,
      dateLabel: `${fmtDate(mine.date, timeZone)} · ${formatInZone(mine.date, timeZone, { timeStyle: 'short' })}`,
      doctor: mine.doctor.name,
      specialty: mine.doctor.specialty,
      clinic: mine.clinic.name,
    },
    timezone: timeZone,
    checkedIn,
    checkedInAt: mine.checkedInAt,
    // a visit tomorrow is not "not checked in yet": the prompt belongs to today's
    isToday: dateKeyInZone(mine.date, timeZone) === dateKeyInZone(new Date(), timeZone),
    // no position until the clinic marks the patient as arrived
    position: checkedIn ? (ahead === null ? null : ahead + 1) : null,
    ahead,
    waitingNow: queue.length,
    myTurn: checkedIn && ahead === 0,
    estimatedWaitMin: ahead === null ? null : ahead * AVG_CONSULT_MIN,
    serving: queue[0]?.patientName ?? null,
  });
}
