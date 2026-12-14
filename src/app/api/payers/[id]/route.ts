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

  const [invoices, payments, totals] = await Promise.all([
    prisma.invoice.findMany({
      where: { clinicId, payerId: payer.id, ...NOT_DELETED },
      orderBy: { issuedAt: 'desc' },
      take: 50,
      select: {
        id: true, number: true, issuedAt: true, totalMinor: true,
        payerShareMinor: true, patientShareMinor: true, payerPaidMinor: true, status: true,
        patient: { select: { name: true } },
      },
    }),
    prisma.payerPayment.findMany({ where: { clinicId, payerId: payer.id }, orderBy: { receivedAt: 'desc' }, take: 50 }),
    // the totals cover every invoice this payer covers, not the fifty rows on the page:
    // a statement whose total stops at the page length understates what is owed
    prisma.invoice.aggregate({
      where: { clinicId, payerId: payer.id, ...NOT_DELETED },
      _sum: { payerShareMinor: true, payerPaidMinor: true },
    }),
  ]);

  const billedMinor = totals._sum.payerShareMinor ?? 0;
  const paidMinor = payments.reduce((sum, p) => sum + p.amountMinor, 0);

  // Allocation is recorded once, when a transfer is posted (reallocatePayer in
  // lib/payers), and this route reports what was recorded. Re-deriving it here
  // meant two readers of the same payer could see different rows — the invoice
  // list reading payerPaidMinor and the statement reading its own recomputation.
  const settledByPayer = totals._sum.payerPaidMinor ?? 0;

  return ok({
    payer,
    billedMinor,
    paidMinor,
    outstandingMinor: billedMinor - paidMinor,
    unallocatedMinor: Math.max(0, paidMinor - settledByPayer),
    invoices: invoices.map(i => ({
      ...i, patient: i.patient.name,
      settledByPayerMinor: i.payerPaidMinor ?? 0,
      remainingByPayerMinor: Math.max(0, i.payerShareMinor - (i.payerPaidMinor ?? 0)),
    })),
    payments,
  });
}
