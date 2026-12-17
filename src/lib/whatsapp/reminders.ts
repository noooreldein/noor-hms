/**
 * The 24-hour appointment reminder.
 *
 * The job is safe to run as often as you like: it looks for visits that start in
 * the next day, skips any that already carry `reminderSentAt`, and stamps the
 * appointment in the same step that sends. A re-run after a crash sends nothing
 * twice, and a failed send keeps the error on the row so the desk can see which
 * patients were not reached.
 */
import { prisma } from '../db';
import { sendWhatsApp, toE164 } from '../whatsapp';
import { fmtDateLong, fmtTimeLatin } from '../format';
import { doctorName } from '@/lib/format';

/** How far ahead a reminder goes out. */
export const REMINDER_LEAD_HOURS = 24;
/** How late a reminder may still go out if the job did not run on time. */
export const REMINDER_TOLERANCE_HOURS = 2;

/** The approved template the reminder is sent as (outside the 24-hour window). */
export const REMINDER_TEMPLATE = { name: 'appointment_reminder_24h', language: 'ar' };

export function reminderWindow(now: Date, leadHours = REMINDER_LEAD_HOURS, toleranceHours = REMINDER_TOLERANCE_HOURS) {
  return {
    from: new Date(now.getTime() + (leadHours - toleranceHours) * 3_600_000),
    to: new Date(now.getTime() + (leadHours + toleranceHours) * 3_600_000),
  };
}

export interface ReminderCandidate {
  appointmentId: string;
  clinicId: string;
  clinicName: string;
  timezone: string;
  patientName: string;
  phone: string;
  doctorName: string;
  startsAt: Date;
}

/** The text a patient reads. The template's parameters are the same facts. */
export function reminderBody(c: ReminderCandidate): string {
  return (
    `تذكير بموعدك في ${c.clinicName}\n` +
    `${doctorName(c.doctorName)} — ${fmtDateLong(c.startsAt, c.timezone)} الساعة ${fmtTimeLatin(c.startsAt, c.timezone)}\n` +
    `إن احتجت تغيير الموعد، رد على هذه الرسالة.`
  );
}

export function reminderParams(c: ReminderCandidate): string[] {
  return [
    c.patientName,
    c.clinicName,
    `${doctorName(c.doctorName)}`,
    fmtDateLong(c.startsAt, c.timezone),
    fmtTimeLatin(c.startsAt, c.timezone),
  ];
}

/** Visits that are due a reminder right now. */
export async function dueReminders(now: Date = new Date(), clinicId?: string): Promise<ReminderCandidate[]> {
  const { from, to } = reminderWindow(now);
  const rows = await prisma.appointment.findMany({
    where: {
      status: 'SCHEDULED',
      deletedAt: null,
      reminderSentAt: null,
      date: { gte: from, lte: to },
      patient: { deletedAt: null },
      ...(clinicId ? { clinicId } : {}),
    },
    include: {
      patient: { select: { name: true, phone: true } },
      doctor: { select: { name: true } },
      clinic: { select: { name: true, timezone: true } },
    },
    orderBy: [{ date: 'asc' }, { id: 'asc' }],
  });

  return rows.map(a => ({
    appointmentId: a.id,
    clinicId: a.clinicId,
    clinicName: a.clinic.name,
    timezone: a.clinic.timezone,
    patientName: a.patient.name,
    phone: a.patient.phone,
    doctorName: a.doctor.name,
    startsAt: a.date,
  }));
}

export interface ReminderRun {
  considered: number;
  sent: number;
  dryRun: number;
  failed: number;
  errors: { appointmentId: string; error: string }[];
}

/** Send every reminder that is due, once each. */
export async function runReminders(options: { now?: Date; clinicId?: string; limit?: number } = {}): Promise<ReminderRun> {
  const now = options.now ?? new Date();
  const due = (await dueReminders(now, options.clinicId)).slice(0, options.limit ?? 200);

  const run: ReminderRun = { considered: due.length, sent: 0, dryRun: 0, failed: 0, errors: [] };

  for (const candidate of due) {
    const result = await sendWhatsApp(
      candidate.clinicId,
      toE164(candidate.phone),
      'REMINDER',
      reminderBody(candidate),
      `reminder:${candidate.appointmentId}`,
      { ...REMINDER_TEMPLATE, params: reminderParams(candidate) },
    );

    if (result.status === 'FAILED') {
      run.failed += 1;
      run.errors.push({ appointmentId: candidate.appointmentId, error: result.error ?? 'unknown' });
      await prisma.appointment.update({
        where: { id: candidate.appointmentId },
        data: { reminderError: result.error ?? 'unknown' },
      });
      continue;
    }

    if (result.status === 'DRY_RUN') run.dryRun += 1;
    else run.sent += 1;

    await prisma.appointment.update({
      where: { id: candidate.appointmentId },
      data: { reminderSentAt: now, reminderError: null },
    });
  }

  return run;
}
