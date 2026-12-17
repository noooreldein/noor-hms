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

  const [invoices, payments, totals, creditNotes, pendingResolution] = await Promise.all([
    prisma.invoice.findMany({
      where: { clinicId, payerId: payer.id, ...NOT_DELETED },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      take: 50,
      select: {
        id: true, number: true, issuedAt: true, totalMinor: true,
        payerShareMinor: true, patientShareMinor: true, payerPaidMinor: true, status: true,
        visitCancelledAt: true, resolutionKind: true,
        patient: { select: { name: true } },
      },
    }),
    prisma.payerPayment.findMany({ where: { clinicId, payerId: payer.id }, orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }], take: 50 }),
    // the totals cover every invoice this payer covers, not the fifty rows on the page:
    // a statement whose total stops at the page length understates what is owed
    prisma.invoice.aggregate({
      where: { clinicId, payerId: payer.id, ...NOT_DELETED, visitCancelledAt: null },
      _sum: { payerShareMinor: true, payerPaidMinor: true },
    }),
    // invoices whose visit was cancelled and nobody has decided about: money to resolve,
    // not money to chase, so it is reported apart from الباقي
    prisma.creditNote.findMany({
      where: { clinicId, payerId: payer.id, deletedAt: null },
      select: { id: true, number: true, amountMinor: true, reason: true, issuedAt: true, invoice: { select: { number: true } } },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      take: 50,
    }),
    prisma.invoice.findMany({
      where: { clinicId, payerId: payer.id, ...NOT_DELETED, visitCancelledAt: { not: null }, resolutionKind: null },
      select: { id: true, number: true, payerShareMinor: true, payerPaidMinor: true, patient: { select: { name: true } } },
      orderBy: { visitCancelledAt: 'asc' },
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
    // the documents that reversed money this payer had sent, so a zero balance can explain
    // itself instead of looking like the payments vanished
    creditedMinor: creditNotes.reduce((sum, n) => sum + n.amountMinor, 0),
    creditNotes: creditNotes.map(n => ({
      id: n.id, number: n.number, amountMinor: n.amountMinor, reason: n.reason,
      issuedAt: n.issuedAt, invoiceNumber: n.invoice.number,
    })),
    // what the desk still has to decide about, and it is not counted in الباقي
    needsResolutionMinor: pendingResolution.reduce(
      (sum, i) => sum + Math.max(0, i.payerShareMinor - (i.payerPaidMinor ?? 0)), 0),
    pendingResolution: pendingResolution.map(i => ({
      id: i.id, number: i.number, patient: i.patient.name,
      amountMinor: Math.max(0, i.payerShareMinor - (i.payerPaidMinor ?? 0)),
    })),
    invoices: invoices.map(i => ({
      ...i, patient: i.patient.name,
      settledByPayerMinor: i.payerPaidMinor ?? 0,
      remainingByPayerMinor: Math.max(0, i.payerShareMinor - (i.payerPaidMinor ?? 0)),
    })),
    payments,
  });
}
