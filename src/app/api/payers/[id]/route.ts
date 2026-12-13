import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';

/**
 * What a payer owes and what it has paid, kept apart from the patients' money.
 *
 * The failure this prevents: a clinic that thinks a company has paid because the
 * patient did. Billed is the sum of the payer shares on the invoices it covers;
 * paid is the sum of the transfers it sent; neither touches the patient's balance.
 */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  const payer = await prisma.payer.findFirst({ where: { id: params.id, clinicId } });
  if (!payer) return bad('جهة التحمل غير موجودة', 404);

  const [invoices, payments] = await Promise.all([
    prisma.invoice.findMany({
      where: { clinicId, payerId: payer.id, ...NOT_DELETED },
      orderBy: { issuedAt: 'desc' },
      take: 50,
      select: {
        id: true, number: true, issuedAt: true, totalMinor: true,
        payerShareMinor: true, patientShareMinor: true,
        patient: { select: { name: true } },
      },
    }),
    prisma.payerPayment.findMany({ where: { clinicId, payerId: payer.id }, orderBy: { receivedAt: 'desc' }, take: 50 }),
  ]);

  const billedMinor = invoices.reduce((sum, i) => sum + i.payerShareMinor, 0);
  const paidMinor = payments.reduce((sum, p) => sum + p.amountMinor, 0);

  return ok({
    payer,
    billedMinor,
    paidMinor,
    outstandingMinor: billedMinor - paidMinor,
    invoices: invoices.map(i => ({ ...i, patient: i.patient.name })),
    payments,
  });
}
