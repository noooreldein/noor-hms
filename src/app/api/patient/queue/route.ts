import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { ok } from '@/lib/api';
import { startOfDay, endOfDay } from '@/lib/dates';

const AVG_CONSULT_MIN = 20; // used only for a friendly wait estimate

/**
 * Live queue position: "كام مريض قدامي لحد ما دوري يجي؟"
 * The position updates automatically as earlier patients are
 * marked COMPLETED/CANCELLED/NO_SHOW by the clinic.
 */
export async function GET() {
  const { session, error } = await requirePatient();
  if (error) return error;

  // my next scheduled appointment from today onwards
  const mine = await prisma.appointment.findFirst({
    where: {
      status: 'SCHEDULED',
      date: { gte: startOfDay() },
      deletedAt: null,
      patient: { patientUserId: session.userId, deletedAt: null },
    },
    orderBy: { date: 'asc' },
    include: {
      doctor: { select: { name: true, specialty: true } },
      clinic: { select: { name: true } },
    },
  });

  if (!mine) return ok({ active: false });

  const day = await prisma.appointment.findMany({
    where: {
      doctorId: mine.doctorId,
      deletedAt: null,
      date: { gte: startOfDay(mine.date), lte: endOfDay(mine.date) },
    },
    orderBy: { date: 'asc' },
  });

  const scheduled = day.filter(a => a.status === 'SCHEDULED');
  const ahead = scheduled.filter(a => a.date < mine.date).length;
  const serving = scheduled[0] ?? null;

  return ok({
    active: true,
    appointment: {
      id: mine.id,
      date: mine.date,
      doctor: mine.doctor.name,
      specialty: mine.doctor.specialty,
      clinic: mine.clinic.name,
    },
    position: ahead + 1,
    ahead,
    waitingNow: scheduled.length,
    totalToday: day.length,
    servingAt: serving?.date ?? null,
    myTurn: ahead === 0,
    estimatedWaitMin: ahead * AVG_CONSULT_MIN,
  });
}
