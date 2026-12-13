import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { getClinicTimezone } from '@/lib/scheduling-service';
import { dateKeyInZone, formatInZone, zonedWallClockToUtc } from '@/lib/time';

/**
 * What the desk should know before it books this patient again.
 *
 * Two facts, both small and both without a warning dialog: the last few
 * appointments they did not attend, and whether they already hold one on the
 * day being booked. One missed appointment is life, not a score — the desk
 * needs the fact, not a judgement.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const timeZone = await getClinicTimezone(cid);
  // the desk sends whatever the slot picker holds, which is a full instant:
  // take the day from it rather than demanding a bare yyyy-mm-dd
  const dateKey = (req.nextUrl.searchParams.get('date') ?? '').slice(0, 10);

  const patient = await prisma.patient.findFirst({
    where: { id: params.id, clinicId: cid, ...NOT_DELETED },
    select: { id: true },
  });
  if (!patient) return bad('المريض غير موجود', 404);

  const noShows = await prisma.appointment.findMany({
    where: { clinicId: cid, patientId: params.id, status: 'NO_SHOW', ...NOT_DELETED },
    orderBy: { date: 'desc' },
    take: 3,
    select: { date: true },
  });

  const sameDay = /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
    ? await prisma.appointment.findMany({
        where: {
          clinicId: cid, patientId: params.id, ...NOT_DELETED,
          status: { in: ['SCHEDULED', 'COMPLETED', 'NO_SHOW'] },
          date: {
            gte: zonedWallClockToUtc(dateKey, 0, timeZone),
            lt: new Date(zonedWallClockToUtc(dateKey, 0, timeZone).getTime() + 24 * 3600 * 1000),
          },
        },
        orderBy: { date: 'asc' },
        select: { id: true, date: true, status: true, doctor: { select: { name: true } } },
      })
    : [];

  return ok({
    noShows: noShows.map(n => ({ label: formatInZone(n.date, timeZone, { dateStyle: 'short' }) })),
    sameDay: sameDay.map(a => ({
      id: a.id,
      time: formatInZone(a.date, timeZone, { timeStyle: 'short' }),
      doctor: a.doctor.name,
      status: a.status,
    })),
  });
}
