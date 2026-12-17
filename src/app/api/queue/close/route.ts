import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { getClinicTimezone } from '@/lib/scheduling-service';
import { dateKeyInZone, zonedWallClockToUtc } from '@/lib/time';

/**
 * Close a doctor's day.
 *
 * This is the only thing that turns «متأخر عن ميعاده» into «مش جاي»: a person
 * saying the session is over. Everything still booked for today, not checked
 * in, and past its slot becomes a no-show; a slot later today stays late,
 * because the session is not over for it. Nothing is deleted — a patient who
 * turns up afterwards is checked in and the no-show is recorded as undone.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => ({}));
  const doctorId = String(body.doctorId ?? '');
  if (!doctorId) return bad('اختر الطبيب');

  const doctor = await prisma.doctor.findFirst({ where: { id: doctorId, clinicId: cid }, select: { id: true, name: true } });
  if (!doctor) return bad('الطبيب غير موجود', 404);

  const timeZone = await getClinicTimezone(cid);
  const dayKey = dateKeyInZone(new Date(), timeZone);
  const dayStart = zonedWallClockToUtc(dayKey, 0, timeZone);
  const dayEnd = dayStart.getTime() + 24 * 3600 * 1000;

  // A day can be closed more than once. The first close is not special: each
  // close takes only the slots that have passed and are still open, so a slot
  // that was in the future at nine is picked up by the close at midnight
  // instead of being stranded as «متأخر» forever.
  const previous = await prisma.queueDayClose.findMany({
    where: { clinicId: cid, doctorId, dayKey },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { createdAt: true, noShowCount: true },
  });

  const rows = await prisma.appointment.findMany({
    where: {
      clinicId: cid, doctorId, ...NOT_DELETED, status: 'SCHEDULED', checkedInAt: null,
      date: { gte: dayStart, lt: new Date(dayEnd) },
    },
    select: { id: true, date: true },
  });
  const passed = rows.filter(a => a.date.getTime() <= Date.now()).map(a => a.id);

  // A close that changes nothing is not a record: pressing it all evening would
  // fill the day with rows saying nothing happened, and the log is only worth
  // reading if every line in it moved someone.
  if (!passed.length) {
    return ok({ closed: false, noShowCount: 0, stillLate: rows.length, closes: previous.length, closedByName: null });
  }

  const me = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  const closedByName = me?.name ?? 'الاستقبال';

  await prisma.$transaction(async tx => {
    if (passed.length) {
      await tx.appointment.updateMany({ where: { id: { in: passed } }, data: { status: 'NO_SHOW' } });
    }
    await tx.queueDayClose.create({
      data: { clinicId: cid, doctorId, dayKey, closedById: session.userId, closedByName, noShowCount: passed.length },
    });
  });

  return ok({
    closed: true,
    noShowCount: passed.length,
    stillLate: rows.length - passed.length,
    closedByName,
    closes: previous.length + 1,
  });
}
