import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { summarizeByDoctor } from '@/lib/reports';
import { zonedWallClockToUtc, addDaysToDateKey, dateKeyInZone } from '@/lib/time';

/**
 * Money collected per doctor, from the payments (not from invoice status), with
 * the appointments each doctor saw in the same window for context.
 */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const clinic = await prisma.clinic.findUnique({
    where: { id: cid }, select: { timezone: true },
  });
  const timezone = clinic?.timezone || 'Africa/Cairo';
  const params = new URL(req.url).searchParams;

  const toKey = params.get('to') && /^\d{4}-\d{2}-\d{2}$/.test(params.get('to')!)
    ? params.get('to')!
    : dateKeyInZone(new Date(), timezone);
  const fromKey = params.get('from') && /^\d{4}-\d{2}-\d{2}$/.test(params.get('from')!)
    ? params.get('from')!
    : addDaysToDateKey(toKey, -29);

  const start = zonedWallClockToUtc(fromKey, 0, timezone);
  const end = zonedWallClockToUtc(addDaysToDateKey(toKey, 1), 0, timezone);

  const [payments, doctors, appointments] = await Promise.all([
    prisma.payment.findMany({
      where: { clinicId: cid, voidedAt: null, receivedAt: { gte: start, lt: end } },
      select: { amountMinor: true, method: true, receivedAt: true, doctorId: true, invoiceId: true },
    }),
    prisma.doctor.findMany({ where: { clinicId: cid }, select: { id: true, name: true, specialty: true } }),
    prisma.appointment.findMany({
      where: { clinicId: cid, deletedAt: null, date: { gte: start, lt: end } },
      select: { doctorId: true, status: true },
    }),
  ]);

  const rows = summarizeByDoctor(payments, doctors).map(row => ({
    ...row,
    specialty: doctors.find(d => d.id === row.doctorId)?.specialty ?? null,
    appointments: appointments.filter(a => a.doctorId === row.doctorId).length,
    completed: appointments.filter(a => a.doctorId === row.doctorId && a.status === 'COMPLETED').length,
  }));

  return ok({
    from: fromKey,
    to: toKey,
    totalMinor: payments.reduce((s, p) => s + p.amountMinor, 0),
    rows,
  });
}
