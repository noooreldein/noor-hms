/**
 * A payer's money, applied to the invoices it covers.
 *
 * A transfer from a company is not tied to one invoice, so it settles that
 * payer's invoices oldest first — the way a statement works — and the settled
 * amount is written onto each invoice. That is what lets `status` mean «paid»
 * when the company has paid, instead of an invoice sitting at PARTIAL forever
 * because only the patient's share was counted.
 *
 * Reallocating is idempotent: it recomputes from the payer's transfers every
 * time, so a corrected or deleted payment can never leave a stale settled amount
 * behind on an invoice.
 */
import { prisma } from './db';
import { NOT_DELETED } from './soft-delete';
import { statusOf } from './invoice-status';

export async function reallocatePayer(clinicId: string, payerId: string) {
  const [invoices, payments] = await Promise.all([
    prisma.invoice.findMany({
      where: { clinicId, payerId, ...NOT_DELETED },
      // oldest first, and when two invoices were issued the same day the number decides:
      // an allocation that depends on row order is an allocation two readers can disagree
      // about, which is how a statement and an invoice came to say different things
      orderBy: [{ issuedAt: 'asc' }, { number: 'asc' }],
      select: { id: true, totalMinor: true, paidMinor: true, payerShareMinor: true, payerPaidMinor: true },
    }),
    prisma.payerPayment.findMany({ where: { clinicId, payerId }, select: { amountMinor: true } }),
  ]);

  let toAllocate = payments.reduce((sum, p) => sum + p.amountMinor, 0);
  const updates: { id: string; payerPaidMinor: number; status: 'PAID' | 'PARTIAL' | 'UNPAID' }[] = [];

  for (const invoice of invoices) {
    const settled = Math.max(0, Math.min(invoice.payerShareMinor, toAllocate));
    toAllocate -= settled;
    // one rule for «is this paid», shared with the invoice list and the reports
    const status = statusOf({
      totalMinor: invoice.totalMinor, paidMinor: invoice.paidMinor, payerPaidMinor: settled,
    });
    if (settled !== invoice.payerPaidMinor) updates.push({ id: invoice.id, payerPaidMinor: settled, status });
    else if (status !== (invoice as any).status) updates.push({ id: invoice.id, payerPaidMinor: settled, status });
  }

  await prisma.$transaction(updates.map(u => prisma.invoice.update({
    where: { id: u.id },
    data: { payerPaidMinor: u.payerPaidMinor, status: u.status },
  })));

  return { invoices: invoices.length, updated: updates.length, unallocatedMinor: Math.max(0, toAllocate) };
}
