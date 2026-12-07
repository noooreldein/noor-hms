/**
 * Server side of scheduling: loads a doctor's day (hours, breaks, time off,
 * booked appointments) and validates a requested slot against it.
 */
import { prisma } from './db';
import {
  BookedInterval, GenerateSlotsInput, generateSlots, resolveRangesForWeekday, resolveSlotMinutes,
} from './scheduling';
import { addDaysToDateKey, dateKeyInZone, weekdayOfDateKey, zonedWallClockToUtc, DEFAULT_TIMEZONE } from './time';

export async function getClinicTimezone(clinicId: string): Promise<string> {
  const clinic = await prisma.clinic.findUnique({
    where: { id: clinicId }, select: { timezone: true },
  });
  return clinic?.timezone || DEFAULT_TIMEZONE;
}

export interface DaySchedule {
  timeZone: string;
  slotMinutes: number;
  /** False when neither the clinic nor the doctor has any working hours yet. */
  hasAnyHours: boolean;
  input: GenerateSlotsInput;
}

/**
 * Everything needed to compute the bookable slots of one doctor on one day.
 * `excludeAppointmentId` lets a reschedule ignore the appointment being moved.
 */
export async function loadDaySchedule(params: {
  clinicId: string;
  doctorId: string;
  dateKey: string;
  excludeAppointmentId?: string;
}): Promise<DaySchedule | null> {
  const { clinicId, doctorId, dateKey, excludeAppointmentId } = params;

  const [clinic, doctor, doctorHours, clinicHours, timeOff] = await Promise.all([
    prisma.clinic.findUnique({ where: { id: clinicId }, select: { timezone: true } }),
    prisma.doctor.findFirst({
      where: { id: doctorId, clinicId },
      select: { id: true, slotMinutes: true },
    }),
    prisma.workingHours.findMany({
      where: { doctorId }, select: { weekday: true, startMinute: true, endMinute: true },
    }),
    prisma.clinicHours.findMany({
      where: { clinicId }, select: { weekday: true, startMinute: true, endMinute: true },
    }),
    prisma.doctorTimeOff.findMany({
      where: { doctorId, date: new Date(`${dateKey}T00:00:00Z`) },
      select: { startMinute: true, endMinute: true },
    }),
  ]);
  if (!doctor) return null;

  const timeZone = clinic?.timezone || DEFAULT_TIMEZONE;
  const weekday = weekdayOfDateKey(dateKey);
  const ranges = resolveRangesForWeekday(weekday, doctorHours, clinicHours);

  const allDayBlocked = timeOff.some(t => t.startMinute == null || t.endMinute == null);
  const blocks = timeOff
    .filter((t): t is { startMinute: number; endMinute: number } => t.startMinute != null && t.endMinute != null)
    .map(t => ({ startMinute: t.startMinute, endMinute: t.endMinute }));

  // a day of appointments can straddle midnight in UTC, so widen the window
  const dayStart = zonedWallClockToUtc(dateKey, 0, timeZone);
  const bookedRows = await prisma.appointment.findMany({
    where: {
      clinicId, doctorId,
      deletedAt: null,
      isWalkIn: false,
      status: { not: 'CANCELLED' },
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
      date: {
        gte: new Date(dayStart.getTime() - 24 * 3600 * 1000),
        lt: new Date(dayStart.getTime() + 48 * 3600 * 1000),
      },
    },
    select: { date: true, endsAt: true },
  });
  const booked: BookedInterval[] = bookedRows.map(r => ({ start: r.date, end: r.endsAt }));

  return {
    timeZone,
    slotMinutes: resolveSlotMinutes(doctor),
    hasAnyHours: doctorHours.length > 0 || clinicHours.length > 0,
    input: { dateKey, timeZone, ranges, blocks, allDayBlocked, slotMinutes: doctor.slotMinutes, booked },
  };
}

export type SlotCheck =
  | { ok: true; start: Date; end: Date; slotMinutes: number }
  | { ok: false; reason: 'invalid-date' | 'doctor-missing' | 'not-a-slot' | 'not-configured'; slots: string[] };

/**
 * Validate that `start` is one of the doctor's real slots. This is what stops a
 * client from booking 03:17 on a Sunday: the database constraint only prevents
 * overlaps, not slots outside working hours.
 */
export async function checkSlot(params: {
  clinicId: string;
  doctorId: string;
  start: Date;
  serviceId?: string | null;
  excludeAppointmentId?: string;
}): Promise<SlotCheck> {
  const { clinicId, doctorId, start, serviceId, excludeAppointmentId } = params;
  const timeZone = await getClinicTimezone(clinicId);
  const dateKey = dateKeyInZone(start, timeZone);

  const schedule = await loadDaySchedule({ clinicId, doctorId, dateKey, excludeAppointmentId });
  if (!schedule) return { ok: false, reason: 'doctor-missing', slots: [] };
  // nothing is bookable before the clinic has working hours at all
  if (!schedule.hasAnyHours) return { ok: false, reason: 'not-configured', slots: [] };

  let slotMinutes = schedule.slotMinutes;
  if (serviceId) {
    const service = await prisma.service.findFirst({
      where: { id: serviceId, clinicId },
      select: { minutes: true },
    });
    if (service) slotMinutes = service.minutes;
  }

  const slots = generateSlots({ ...schedule.input, slotMinutes });
  const match = slots.find(s => s.start === start.toISOString());
  if (!match) {
    return { ok: false, reason: 'not-a-slot', slots: slots.slice(0, 40).map(s => s.start) };
  }
  return { ok: true, start: new Date(match.start), end: new Date(match.end), slotMinutes };
}

/** End instant for an appointment that is not slot-validated (walk-ins). */
export function endFrom(start: Date, slotMinutes: number): Date {
  return new Date(start.getTime() + slotMinutes * 60 * 1000);
}

export { addDaysToDateKey };
