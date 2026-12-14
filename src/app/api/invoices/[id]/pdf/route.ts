import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { buildInvoicePdf } from '@/lib/pdf/invoice';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The invoice as a printable PDF: embedded font, shaped Arabic, RTL. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;

  const invoice = await prisma.invoice.findFirst({
    where: { id: params.id, clinicId, ...NOT_DELETED },
    include: {
      lines: { orderBy: { position: 'asc' } },
      patient: { select: { name: true, phone: true, nationalId: true, deletedAt: true } },
      doctor: { select: { name: true } },
      clinic: { select: { name: true, specialty: true, phone: true, address: true, timezone: true, taxRegistrationNumber: true } },
    },
  });
  if (!invoice || invoice.patient.deletedAt) return bad('الفاتورة غير موجودة', 404);

  const pdf = await buildInvoicePdf({
    clinic: invoice.clinic,
    patient: invoice.patient,
    doctor: invoice.doctor,
    invoice: {
      number: invoice.number,
      lines: invoice.lines.map(l => ({
        description: l.description, qty: l.qty,
        unitMinor: l.unitMinor, lineTotalMinor: l.lineTotalMinor,
      })),
      subtotalMinor: invoice.subtotalMinor,
      discountMinor: invoice.discountMinor,
      taxMinor: invoice.taxMinor,
      taxBp: invoice.taxBp,
      totalMinor: invoice.totalMinor,
      paidMinor: invoice.paidMinor,
      status: invoice.status,
      issuedAt: invoice.issuedAt,
      dueAt: invoice.dueAt,
    },
  });

  return new NextResponse(Buffer.from(pdf) as unknown as BodyInit, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="invoice-${invoice.number}.pdf"`,
      'cache-control': 'private, no-store',
    },
  });
}
