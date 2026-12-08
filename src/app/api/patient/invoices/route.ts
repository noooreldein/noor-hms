import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { ok, readPage, pageEnvelope } from '@/lib/api';

export async function GET(req: NextRequest) {
  const { session, error } = await requirePatient();
  if (error) return error;

  const page = readPage(req);
  const where = { patient: { patientUserId: session.userId }, deletedAt: null };
  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where, include: { clinic: { select: { name: true } } }, orderBy: { issuedAt: 'desc' },
      skip: page.skip, take: page.take,
    }),
    prisma.invoice.count({ where }),
  ]);

  return ok(pageEnvelope(invoices.map(i => ({
    id: i.id, number: i.number, totalMinor: i.totalMinor, paidMinor: i.paidMinor,
    balanceMinor: Math.max(0, i.totalMinor - i.paidMinor),
    status: i.status, issuedAt: i.issuedAt, clinic: i.clinic.name,
  })), total, page));
}
