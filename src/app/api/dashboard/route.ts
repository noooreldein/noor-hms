import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { startOfDay, endOfDay } from '@/lib/dates';

/** Overview endpoint — everything scoped to the caller's clinic. */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const [patients, todayAppts, invoices, meds, upcoming] = await Promise.all([
    prisma.patient.count({ where: { clinicId: cid, deletedAt: null } }),
    prisma.appointment.findMany({
      where: { clinicId: cid, deletedAt: null, date: { gte: startOfDay(), lte: endOfDay() } },
      include: { patient: true, doctor: true }, orderBy: { date: 'asc' },
    }),
    prisma.invoice.findMany({ where: { clinicId: cid, deletedAt: null } }),
    prisma.medicine.findMany({ where: { clinicId: cid } }),
    prisma.appointment.findMany({
      where: { clinicId: cid, status: 'SCHEDULED', deletedAt: null, date: { gte: new Date() } },
      include: { patient: true, doctor: true }, orderBy: { date: 'asc' }, take: 5,
    }),
  ]);

  const now = new Date();
  const revenueMonth = invoices
    .filter(i => i.issuedAt.getMonth() === now.getMonth() && i.issuedAt.getFullYear() === now.getFullYear())
    .reduce((s, i) => s + i.total, 0);
  const unpaid = invoices.filter(i => i.status === 'UNPAID').length;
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
    kpis: { patients, todayAppointments: todayAppts.length, revenueMonth, unpaid },
    today: todayAppts.map(a => ({
      id: a.id, date: a.date, status: a.status,
      patient: a.patient.name, doctor: a.doctor.name,
    })),
    upcoming: upcoming.map(a => ({
      id: a.id, date: a.date, patient: a.patient.name, doctor: a.doctor.name,
    })),
    lowStock: lowStock.map(m => ({ id: m.id, name: m.name, stock: m.stock })),
  });
}
