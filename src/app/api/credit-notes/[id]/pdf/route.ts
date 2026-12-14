import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad } from '@/lib/api';
import { buildCreditNotePdf } from '@/lib/pdf/credit-note';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The credit note as a printable PDF, on the same sheet as the invoice it reverses. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;

  const note = await prisma.creditNote.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, deletedAt: null },
    include: {
      patient: { select: { name: true, phone: true } },
      invoice: { select: { number: true } },
      clinic: { select: { name: true, specialty: true, phone: true, address: true, timezone: true, taxRegistrationNumber: true } },
    },
  });
  if (!note) return bad('الإشعار غير موجود', 404);

  const issuer = note.issuedById
    ? await prisma.user.findFirst({ where: { id: note.issuedById }, select: { name: true } })
    : null;

  const pdf = await buildCreditNotePdf({
    clinic: note.clinic,
    patient: note.patient,
    invoiceNumber: note.invoice.number,
    issuedByName: issuer?.name ?? null,
    note: {
      number: note.number,
      reason: note.reason as never,
      reasonNote: note.reasonNote,
      amountMinor: note.amountMinor,
      subtotalMinor: note.subtotalMinor,
      taxMinor: note.taxMinor,
      taxBp: note.taxBp,
      totalMinor: note.totalMinor,
      issuedAt: note.issuedAt,
    },
  });

  return new NextResponse(Buffer.from(pdf) as unknown as BodyInit, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="credit-note-${note.number}.pdf"`,
      'cache-control': 'private, no-store',
    },
  });
}
