import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { ok } from '@/lib/api';

export async function GET() {
  const { session, error } = await requirePatient();
  if (error) return error;

  const invoices = await prisma.invoice.findMany({
    where: { patient: { patientUserId: session.userId }, deletedAt: null },
    include: { clinic: { select: { name: true } } },
    orderBy: { issuedAt: 'desc' },
  });

  return ok(invoices.map(i => ({
    id: i.id, number: i.number, totalMinor: i.totalMinor, paidMinor: i.paidMinor,
    balanceMinor: Math.max(0, i.totalMinor - i.paidMinor),
    status: i.status, issuedAt: i.issuedAt, clinic: i.clinic.name,
  })));
}
