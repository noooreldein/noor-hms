import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { outstandingOf } from '@/lib/invoice-status';
import { requirePatient } from '@/lib/patient-auth';
import { ok, readPage, pageEnvelope } from '@/lib/api';

export async function GET(req: NextRequest) {
  const { session, error } = await requirePatient();
  if (error) return error;

  const page = readPage(req);
  const where = { patient: { patientUserId: session.userId }, deletedAt: null };
  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where, include: { clinic: { select: { name: true } } }, orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      skip: page.skip, take: page.take,
    }),
    prisma.invoice.count({ where }),
  ]);

  return ok(pageEnvelope(invoices.map(i => ({
    id: i.id, number: i.number, totalMinor: i.totalMinor, paidMinor: i.paidMinor,
    // what is still owed by anyone, not just by this patient: a bill their insurer has paid is
    // not a bill they owe. This was Math.max(0, total - paid) and ignored payerPaidMinor, so the
    // portal told a covered patient they owed the full amount.
    balanceMinor: outstandingOf(i),
    status: i.status, issuedAt: i.issuedAt, clinic: i.clinic.name,
  })), total, page));
}
