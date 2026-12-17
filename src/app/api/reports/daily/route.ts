import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { summarizePayments } from '@/lib/reports';
import { isOverdue, outstandingOf } from '@/lib/invoice-status';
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

  const [payments, invoices, appointments, handovers] = await Promise.all([
    prisma.payment.findMany({
      where: { clinicId: cid, voidedAt: null, receivedAt: { gte: start, lt: end } },
      include: {
        patient: { select: { name: true } },
        invoice: { select: { number: true } },
        doctor: { select: { name: true } },
      },
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.invoice.findMany({
      where: { clinicId: cid, deletedAt: null, issuedAt: { gte: start, lt: end } },
      select: { id: true, totalMinor: true, paidMinor: true, payerPaidMinor: true, dueAt: true },
    }),
    prisma.appointment.findMany({
      where: { clinicId: cid, deletedAt: null, date: { gte: start, lt: end } },
      select: { id: true, status: true },
    }),
    // Cash that changed hands on the day, read from the same rows the cash
    // board reads: the giver's count, the receiver's count, the count's
    // difference and the handover's difference. A report that prints a balanced
    // day while a recorded shortfall sits in this table is the defect this
    // product exists to prevent.
    prisma.cashHandover.findMany({
      where: { clinicId: cid, createdAt: { gte: start, lt: end } },
      include: { day: { include: { point: { select: { name: true } } } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
  ]);

  // the handover rows carry ids, not names: resolve them once
  const userIds = [...new Set(handovers.flatMap(h => [h.giverId, h.receiverId]))];
  const names = new Map(
    (await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }))
      .map(u => [u.id, u.name] as const),
  );

  const totals = summarizePayments(payments);

  return ok({
    date: dayKey,
    // a day still in progress is not a closed day: the numbers are what has
    // landed so far, and the page says so instead of printing them as final
    live: dayKey === dateKeyInZone(new Date(), timezone),
    dateLabel: fmtDate(start, timezone),
    timezone,
    ...totals,
    invoicesIssued: invoices.length,
    // the three figures a reader subtracts from each other, all on the same
    // base — the invoices issued this day — so they add up on the page
    invoicedMinor: invoices.reduce((s, i) => s + i.totalMinor, 0),
    coveredMinor: invoices.reduce((s, i) => s + (i.totalMinor - outstandingOf(i)), 0),
    outstandingMinor: invoices.reduce((s, i) => s + outstandingOf(i), 0),
    // the late part of the receivable, decided by the same function the rows use
    overdueMinor: invoices.reduce((s, i) => s + (isOverdue(i) ? outstandingOf(i) : 0), 0),
    appointments: appointments.length,
    completed: appointments.filter(a => a.status === 'COMPLETED').length,
    handovers: handovers.map(h => {
      const openingMinor = h.day.openingFloatMinor;
      // counted − expected is the count difference stored on the day, so
      // expected is exact without recomputing the day's takings here
      const countDiffMinor = h.day.differenceMinor ?? 0;
      const expectedMinor = h.givenMinor - countDiffMinor;
      return {
        id: h.id,
        at: h.createdAt,
        point: h.day.point.name,
        giver: names.get(h.giverId) ?? '—',
        receiver: names.get(h.receiverId) ?? '—',
        openingMinor,
        takenMinor: expectedMinor - openingMinor,
        expectedMinor,
        countedMinor: h.givenMinor,
        countDiffMinor,
        handoverDiffMinor: h.differenceMinor,
        receivedMinor: h.receivedMinor,
      };
    }),
    handoverDiffMinor: handovers.reduce((sum, h) => sum + h.differenceMinor, 0),
    countDiffMinor: handovers.reduce((sum, h) => sum + (h.day.differenceMinor ?? 0), 0),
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
