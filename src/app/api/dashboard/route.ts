import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { startOfDay, endOfDay } from '@/lib/dates';
import { shelfSnapshot } from '@/lib/edition-extras';

/** First instant of the current month, in server time (the clinic's own clock
 *  for a single-deployment install; the reports screen does the zoned version). */
function startOfMonth(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

/** Overview endpoint — everything scoped to the caller's clinic. */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const [patients, todayAppts, invoices, meds, upcoming, monthPayments, unbilled, services] = await Promise.all([
    prisma.patient.count({ where: { clinicId: cid, deletedAt: null } }),
    prisma.appointment.findMany({
      where: { clinicId: cid, deletedAt: null, date: { gte: startOfDay(), lte: endOfDay() } },
      include: { patient: true, doctor: true }, orderBy: [{ date: 'asc' }, { id: 'asc' }],
    }),
    prisma.invoice.findMany({ where: { clinicId: cid, deletedAt: null } }),
    shelfSnapshot(cid),
    prisma.appointment.findMany({
      where: { clinicId: cid, status: 'SCHEDULED', deletedAt: null, date: { gte: new Date() } },
      include: { patient: true, doctor: true }, orderBy: [{ date: 'asc' }, { id: 'asc' }], take: 5,
    }),
    // revenue is what was collected, not what was invoiced
    prisma.payment.findMany({
      where: { clinicId: cid, voidedAt: null, receivedAt: { gte: startOfMonth() } },
      select: { amountMinor: true },
    }),
    // visits that are finished and still owe money: the number the owner acts on
    prisma.appointment.count({
      where: { clinicId: cid, status: 'COMPLETED', deletedAt: null, invoice: { is: null } },
    }),
    // a service with no price is a refusal waiting for the desk, so it is shown
    // before a patient is standing at it
    prisma.service.findMany({ where: { clinicId: cid }, select: { id: true, name: true, priceMinor: true } }),
  ]);

  // The overview used to draw four unrelated counts on one axis — patients, today's
  // appointments, unpaid invoices, low stock. A bar chart compares things that share a
  // unit; those four share none, so the picture said nothing. The clinic's own rhythm is
  // visits per day, which is one series and one unit.
  const weekFrom = startOfDay();
  weekFrom.setDate(weekFrom.getDate() - 6);
  const weekAppts = await prisma.appointment.findMany({
    where: { clinicId: cid, deletedAt: null, date: { gte: weekFrom, lte: endOfDay() } },
    select: { date: true, status: true },
  });
  const week: { label: string; value: number }[] = [];
  for (let back = 6; back >= 0; back -= 1) {
    const day = startOfDay();
    day.setDate(day.getDate() - back);
    const next = new Date(day);
    next.setDate(next.getDate() + 1);
    // a cancelled appointment is a slot that came back, not a visit
    const value = weekAppts.filter(a => a.date >= day && a.date < next && a.status !== 'CANCELLED').length;
    week.push({ label: `${day.getDate()}/${day.getMonth() + 1}`, value });
  }

  const revenueMonthMinor = monthPayments.reduce((s, p) => s + p.amountMinor, 0);
  const unpaid = invoices.filter(i => i.totalMinor > i.paidMinor).length;
  const outstandingMinor = invoices.reduce((s, i) => s + Math.max(0, i.totalMinor - i.paidMinor), 0);
  const lowStock = meds.filter(m => m.stock <= m.minStock);

  // live queue per doctor — waiting counts from today's scheduled appointments
  const waitingByDoctor = new Map<string, { name: string; waiting: number; next: string | null; nextAt: Date | null }>();
  todayAppts.forEach(a => {
    const entry = waitingByDoctor.get(a.doctorId) ?? {
      name: a.doctor.name, waiting: 0, next: null, nextAt: null,
    };
    if (a.status === 'SCHEDULED') {
      entry.waiting += 1;
      if (!entry.nextAt || a.date < entry.nextAt) { entry.next = a.patient.name; entry.nextAt = a.date; }
    }
    waitingByDoctor.set(a.doctorId, entry);
  });

  return ok({
    queue: [...waitingByDoctor.values()].map(q => ({
      doctor: q.name, waiting: q.waiting, next: q.next, nextAt: q.nextAt,
    })),
    kpis: {
      patients, todayAppointments: todayAppts.length,
      revenueMonthMinor, unpaid, outstandingMinor, unbilled,
    },
    today: todayAppts.map(a => ({
      id: a.id, date: a.date, status: a.status,
      patient: a.patient.name, doctor: a.doctor.name,
    })),
    upcoming: upcoming.map(a => ({
      id: a.id, date: a.date, patient: a.patient.name, doctor: a.doctor.name,
    })),
    lowStock: lowStock.map(m => ({ id: m.id, name: m.name, stock: m.stock })),
    week,
    servicesNoPrice: services.filter(s => s.priceMinor <= 0).map(s => ({ id: s.id, name: s.name })),
  });
}
