export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { bad, ok } from '@/lib/api';
import { generateSlots, resolveRangesForWeekday, resolveSlotMinutes } from '@/lib/scheduling';
import { loadDaySchedule, getClinicTimezone } from '@/lib/scheduling-service';
import { dateKeyInZone, isValidDateKey } from '@/lib/time';

/**
 * Real bookable slots for one doctor on one day: working hours minus breaks,
 * minus time off, minus appointments already taken. Public, because the
 * booking page has to show them before anyone logs in.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const doctor = await prisma.doctor.findUnique({
    where: { id: params.id },
    select: { id: true, clinicId: true, name: true, slotMinutes: true, specialty: true },
  });
  if (!doctor) return bad('الطبيب غير موجود', 404);

  const timeZone = await getClinicTimezone(doctor.clinicId);
  const dateParam = req.nextUrl.searchParams.get('date');
  const dateKey = dateParam && isValidDateKey(dateParam) ? dateParam : dateKeyInZone(new Date(), timeZone);
  const serviceId = req.nextUrl.searchParams.get('serviceId');

  const schedule = await loadDaySchedule({ clinicId: doctor.clinicId, doctorId: doctor.id, dateKey });
  if (!schedule) return bad('الطبيب غير موجود', 404);

  let slotMinutes = resolveSlotMinutes(doctor);
  if (serviceId) {
    const service = await prisma.service.findFirst({
      where: { id: serviceId, clinicId: doctor.clinicId }, select: { minutes: true },
    });
    if (service) slotMinutes = service.minutes;
  }

  const slots = generateSlots({ ...schedule.input, slotMinutes, now: new Date() });

  return ok({
    doctorId: doctor.id,
    doctor: doctor.name,
    specialty: doctor.specialty,
    date: dateKey,
    timezone: timeZone,
    slotMinutes,
    slots,
    // what the day looks like, so the UI can explain an empty day
    configured: schedule.hasAnyHours,
    dayOff: schedule.input.allDayBlocked || (schedule.hasAnyHours && schedule.input.ranges.length === 0),
  });
}
