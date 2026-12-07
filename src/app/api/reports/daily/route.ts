import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { summarizePayments } from '@/lib/reports';
import { fmtDate } from '@/lib/format';
import { dateKeyInZone, zonedWallClockToUtc, addDaysToDateKey } from '@/lib/time';

/**
 * The daily close: money taken on one day, split by method, plus the invoices
 * issued and the patients seen. Computed from payments, so voiding a payment
 * corrects the day it belongs to.
 */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const clinic = await prisma.clinic.findUnique({
    where: { id: cid }, select: { timezone: true, name: true },
  });
  const timezone = clinic?.timezone || 'Africa/Cairo';

  const requested = new URL(req.url).searchParams.get('date');
  const dayKey = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested)
    ? requested
    : dateKeyInZone(new Date(), timezone);

  // The day is the clinic's calendar day, not UTC: a payment taken at 00:30
  // Cairo belongs to today's close even though its instant is yesterday in UTC.
  const start = zonedWallClockToUtc(dayKey, 0, timezone);
  const end = zonedWallClockToUtc(addDaysToDateKey(dayKey, 1), 0, timezone);

  const [payments, invoices, appointments] = await Promise.all([
    prisma.payment.findMany({
      where: { clinicId: cid, voidedAt: null, receivedAt: { gte: start, lt: end } },
      include: {
        patient: { select: { name: true } },
        invoice: { select: { number: true } },
        doctor: { select: { name: true } },
      },
      orderBy: { receivedAt: 'desc' },
    }),
    prisma.invoice.findMany({
      where: { clinicId: cid, deletedAt: null, issuedAt: { gte: start, lt: end } },
      select: { id: true, totalMinor: true },
    }),
    prisma.appointment.findMany({
      where: { clinicId: cid, deletedAt: null, date: { gte: start, lt: end } },
      select: { id: true, status: true },
    }),
  ]);

  const totals = summarizePayments(payments);

  return ok({
    date: dayKey,
    dateLabel: fmtDate(start, timezone),
    timezone,
    ...totals,
    invoicesIssued: invoices.length,
    invoicedMinor: invoices.reduce((s, i) => s + i.totalMinor, 0),
    appointments: appointments.length,
    completed: appointments.filter(a => a.status === 'COMPLETED').length,
    rows: payments.map(p => ({
      id: p.id,
      receiptNumber: p.receiptNumber,
      receivedAt: p.receivedAt,
      patient: p.patient.name,
      doctor: p.doctor?.name ?? null,
      invoiceNumber: p.invoice.number,
      method: p.method,
      amountMinor: p.amountMinor,
    })),
  });
}
