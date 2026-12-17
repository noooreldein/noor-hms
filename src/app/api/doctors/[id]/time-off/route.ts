import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { addDaysToDateKey, isValidDateKey, wallClockInZone, zonedWallClockToUtc, formatInZone } from '@/lib/time';
import { getClinicTimezone } from '@/lib/scheduling-service';

/** Bookings a leave window strands: scheduled visits whose start falls inside it. */
async function strandedBy(
  clinicId: string,
  doctorId: string,
  dateKey: string,
  startMinute: number | null,
  endMinute: number | null,
) {
  const timeZone = await getClinicTimezone(clinicId);
  const dayStart = zonedWallClockToUtc(dateKey, 0, timeZone);
  const dayEnd = zonedWallClockToUtc(addDaysToDateKey(dateKey, 1), 0, timeZone);
  const booked = await prisma.appointment.findMany({
    where: { clinicId, doctorId, deletedAt: null, status: 'SCHEDULED', date: { gte: dayStart, lt: dayEnd } },
    include: { patient: { select: { name: true } } },
    orderBy: [{ date: 'asc' }, { id: 'asc' }],
  });
  const from = startMinute ?? 0;
  const to = endMinute ?? 24 * 60;
  return booked
    .filter(a => {
      const minute = wallClockInZone(a.date, timeZone).minuteOfDay;
      return minute >= from && minute < to;
    })
    .map(a => ({
      id: a.id,
      patient: a.patient.name,
      time: formatInZone(a.date, timeZone, { timeStyle: 'short' }),
      // a visit the patient booked themselves, through the portal: nobody at
      // the desk has spoken to them yet, so the call is owed by the clinic
      online: (a.notes ?? '').startsWith('حجز أونلاين'),
    }));
}

/** Days (or part-days) the doctor is not available. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const doctor = await prisma.doctor.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!doctor) return bad('الطبيب غير موجود', 404);
  const timeOff = await prisma.doctorTimeOff.findMany({
    where: { doctorId: doctor.id, date: { gte: new Date(new Date().toISOString().slice(0, 10)) } },
    orderBy: [{ date: 'asc' }],
  });
  // a leave saved in the morning strands patients for the afternoon, so each
  // row carries the visits that still need moving rather than a bare date
  const withStranded = await Promise.all(timeOff.map(async t => ({
    ...t,
    stranded: await strandedBy(
      session.clinicId!, doctor.id, t.date.toISOString().slice(0, 10), t.startMinute, t.endMinute,
    ),
  })));
  return ok(withStranded);
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const doctor = await prisma.doctor.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!doctor) return bad('الطبيب غير موجود', 404);
  if (session.role === 'ASSISTANT') return bad('لا يُسمح للمساعد بتعديل الإجازات', 403);

  const body = await req.json().catch(() => null);
  const date = String(body?.date ?? '');
  if (!isValidDateKey(date)) return bad('تاريخ غير صالح');

  const wholeDay = body?.startMinute == null || body?.endMinute == null;

  // A doctor marked away over a day of booked patients is how a clinic stops
  // trusting the calendar, so the day's bookings are read before the leave is
  // saved. It is a refusal, not a wall: the desk can save anyway once it has
  // seen who is booked, because illness does not negotiate.
  const conflicts = await strandedBy(
    session.clinicId!, doctor.id, date,
    wholeDay ? null : Number(body?.startMinute),
    wholeDay ? null : Number(body?.endMinute),
  );

  if (conflicts.length && body?.force !== true) {
    return Response.json({
      error: `لدى الطبيب ${conflicts.length} موعد محجوز في هذا الوقت — إذا سُجلت الإجازة بقيت محجوزة وتحتاج تأجيلاً أو إلغاءً.`,
      conflicts,
    }, { status: 409 });
  }
  if (!wholeDay) {
    const startMinute = Number(body.startMinute);
    const endMinute = Number(body.endMinute);
    if (!Number.isInteger(startMinute) || !Number.isInteger(endMinute) || endMinute <= startMinute) {
      return bad('وقت غير صالح');
    }
    const row = await prisma.doctorTimeOff.create({
      data: {
        clinicId: session.clinicId!, doctorId: doctor.id,
        date: new Date(`${date}T00:00:00Z`),
        startMinute, endMinute, reason: body.reason || null,
      },
    });
    return ok(row);
  }

  const row = await prisma.doctorTimeOff.create({
    data: {
      clinicId: session.clinicId!, doctorId: doctor.id,
      date: new Date(`${date}T00:00:00Z`),
      startMinute: null, endMinute: null, reason: body?.reason || null,
    },
  });
  return ok(row);
}
