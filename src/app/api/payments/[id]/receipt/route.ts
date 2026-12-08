import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad } from '@/lib/api';
import { buildReceiptPdf } from '@/lib/pdf/receipt';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The printable receipt for one payment. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;

  const payment = await prisma.payment.findFirst({
    where: { id: params.id, clinicId: session.clinicId! },
    include: {
      invoice: { select: { number: true, totalMinor: true, paidMinor: true } },
      patient: { select: { name: true, phone: true } },
      clinic: { select: { name: true, specialty: true, phone: true, address: true, timezone: true } },
    },
  });
  if (!payment) return bad('الدفعة غير موجودة', 404);

  // What the invoice owed right after this payment, not what it owes today:
  // a receipt reprinted later must still show the balance it was handed with.
  const later = await prisma.payment.aggregate({
    where: {
      clinicId: session.clinicId!, invoiceId: payment.invoiceId, voidedAt: null,
      receivedAt: { gt: payment.receivedAt },
    },
    _sum: { amountMinor: true },
  });
  const paidAfterThis = Math.max(0, payment.invoice.paidMinor - (later._sum.amountMinor ?? 0));

  const pdf = await buildReceiptPdf({
    clinic: payment.clinic,
    patient: payment.patient,
    invoice: { number: payment.invoice.number, totalMinor: payment.invoice.totalMinor },
    payment: {
      receiptNumber: payment.receiptNumber,
      amountMinor: payment.amountMinor,
      method: payment.method,
      tenderedMinor: payment.tenderedMinor,
      changeMinor: payment.changeMinor,
      reference: payment.reference,
      note: payment.note,
      receivedAt: payment.receivedAt,
      voidedAt: payment.voidedAt,
    },
    remainingMinor: Math.max(0, payment.invoice.totalMinor - paidAfterThis),
  });

  return new NextResponse(Buffer.from(pdf) as unknown as BodyInit, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="receipt-${payment.receiptNumber}.pdf"`,
      'cache-control': 'private, no-store',
    },
  });
}
