import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { monthKey } from '@/lib/dates';

/** Analytics endpoint — the clinic's own numbers only. */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const [invoices, appointments, patients, meds] = await Promise.all([
    prisma.invoice.findMany({ where: { clinicId: cid, deletedAt: null } }),
    prisma.appointment.findMany({ where: { clinicId: cid, deletedAt: null } }),
    prisma.patient.count({ where: { clinicId: cid, deletedAt: null } }),
    prisma.medicine.findMany({ where: { clinicId: cid } }),
  ]);

  const months: { key: string; revenue: number; appts: number }[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: monthKey(d), revenue: 0, appts: 0 });
  }
  invoices.forEach(inv => {
    const m = months.find(x => x.key === monthKey(inv.issuedAt));
    if (m) m.revenue += inv.total;
  });
  appointments.forEach(a => {
    const m = months.find(x => x.key === monthKey(a.date));
    if (m) m.appts += 1;
  });

  const byDoctor = new Map<string, number>();
  appointments.forEach(a => byDoctor.set(a.doctorId, (byDoctor.get(a.doctorId) ?? 0) + 1));
  const doctors = await prisma.doctor.findMany({ where: { clinicId: cid } });

  return ok({
    totalRevenue: invoices.reduce((s, i) => s + i.total, 0),
    paidRevenue: invoices.filter(i => i.status === 'PAID').reduce((s, i) => s + i.total, 0),
    outstanding: invoices.filter(i => i.status === 'UNPAID').reduce((s, i) => s + i.total, 0),
    months: months.map(m => ({
      label: m.key.split('-')[1] + '/' + m.key.slice(2, 4),
      revenue: Math.round(m.revenue),
      appointments: m.appts,
    })),
    byDoctor: [...byDoctor.entries()].map(([id, count]) => ({
      label: doctors.find(d => d.id === id)?.name?.split(' ')[0] ?? '—', value: count,
    })),
    statusCounts: ['SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'].map(s => ({
      label: ({ SCHEDULED: 'محجوز', COMPLETED: 'تم', CANCELLED: 'ملغي', NO_SHOW: 'لم يحضر' } as any)[s],
      value: appointments.filter(a => a.status === s).length,
    })),
    inventoryValue: meds.reduce((s, m) => s + m.stock * m.price, 0),
    patients,
  });
}
