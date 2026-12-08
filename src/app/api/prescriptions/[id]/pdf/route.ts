import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { buildPrescriptionPdf, type PrescriptionMedication } from '@/lib/pdf/prescription';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The prescription as a printable PDF: embedded font, shaped Arabic, RTL. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;

  const prescription = await prisma.prescription.findFirst({
    where: { id: params.id, clinicId, ...NOT_DELETED },
    include: {
      patient: { select: { name: true, phone: true, nationalId: true, birthDate: true, gender: true, deletedAt: true } },
      doctor: { select: { name: true, specialty: true } },
      clinic: { select: { name: true, specialty: true, phone: true, address: true, timezone: true } },
    },
  });
  if (!prescription || prescription.patient.deletedAt) return bad('الروشتة غير موجودة', 404);

  const pdf = await buildPrescriptionPdf({
    clinic: prescription.clinic,
    doctor: prescription.doctor,
    patient: prescription.patient,
    prescription: {
      diagnosis: prescription.diagnosis,
      medications: (prescription.medications ?? []) as unknown as PrescriptionMedication[],
      notes: prescription.notes,
      createdAt: prescription.createdAt,
    },
  });

  return new NextResponse(Buffer.from(pdf) as unknown as BodyInit, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="prescription-${prescription.id}.pdf"`,
      'cache-control': 'private, no-store',
    },
  });
}
