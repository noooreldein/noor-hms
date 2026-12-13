import { prisma } from '@/lib/db';
import { outstandingOf } from '@/lib/invoice-status';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { monthKey } from '@/lib/dates';
import { monthlyRevenue, summarizeByDoctor } from '@/lib/reports';

/**
 * Analytics endpoint — the clinic's own numbers only.
 *
 * Revenue is the sum of the payments actually taken (voided ones excluded),
 * not the total of the invoices marked paid: an invoice is an opinion, a
 * payment is money that moved. Outstanding is what the invoices still owe.
 */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const [payments, invoices, appointments, patients, meds, doctors] = await Promise.all([
    prisma.payment.findMany({
      where: { clinicId: cid, voidedAt: null },
      select: { amountMinor: true, method: true, receivedAt: true, doctorId: true, invoiceId: true },
    }),
    prisma.invoice.findMany({
      where: { clinicId: cid, deletedAt: null },
      select: { totalMinor: true, paidMinor: true, payerPaidMinor: true, status: true, issuedAt: true },
    }),
    prisma.appointment.findMany({
      where: { clinicId: cid, deletedAt: null },
      select: { id: true, date: true, status: true, doctorId: true },
    }),
    prisma.patient.count({ where: { clinicId: cid, deletedAt: null } }),
    prisma.medicine.findMany({ where: { clinicId: cid }, select: { stock: true, priceMinor: true } }),
    prisma.doctor.findMany({ where: { clinicId: cid }, select: { id: true, name: true } }),
  ]);

  const months: string[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    months.push(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  }
  const revenueByMonth = monthlyRevenue(payments, months, receivedAt => monthKey(receivedAt));
  const appointmentsByMonth = new Map(months.map(m => [m, 0]));
  appointments.forEach(a => {
    const key = monthKey(a.date);
    if (appointmentsByMonth.has(key)) appointmentsByMonth.set(key, (appointmentsByMonth.get(key) ?? 0) + 1);
  });

  const invoicedMinor = invoices.reduce((s, i) => s + i.totalMinor, 0);
  const collectedOnInvoices = invoices.reduce((s, i) => s + i.paidMinor + i.payerPaidMinor, 0);
  // the same rule the invoice list uses, so a report cannot disagree with it
  const outstandingMinor = invoices.reduce((s, i) => s + outstandingOf(i), 0);

  const byDoctorAppointments = new Map<string, number>();
  appointments.forEach(a => byDoctorAppointments.set(a.doctorId, (byDoctorAppointments.get(a.doctorId) ?? 0) + 1));

  return ok({
    collectedMinor: payments.reduce((s, p) => s + p.amountMinor, 0),
    collectedOnInvoicesMinor: collectedOnInvoices,
    invoicedMinor,
    outstandingMinor,
    months: revenueByMonth.map((m, index) => ({
      label: months[index].slice(5, 7) + '/' + months[index].slice(0, 4),
      revenueMinor: m.totalMinor,
      payments: m.count,
      appointments: appointmentsByMonth.get(months[index]) ?? 0,
    })),
    byDoctor: [...byDoctorAppointments.entries()].map(([id, count]) => ({
      label: doctors.find(d => d.id === id)?.name?.split(' ')[0] ?? '—', value: count,
    })),
    collectedByDoctor: summarizeByDoctor(payments, doctors).map(row => ({
      label: row.name, value: Math.round(row.collectedMinor / 100),
      collectedMinor: row.collectedMinor, payments: row.payments, invoices: row.invoices,
    })),
    statusCounts: ['SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'].map(s => ({
      label: ({ SCHEDULED: 'محجوز', COMPLETED: 'تم', CANCELLED: 'ملغي', NO_SHOW: 'لم يحضر' } as Record<string, string>)[s],
      value: appointments.filter(a => a.status === s).length,
    })),
    inventoryValueMinor: meds.reduce((s, m) => s + m.stock * m.priceMinor, 0),
    patients,
  });
}
