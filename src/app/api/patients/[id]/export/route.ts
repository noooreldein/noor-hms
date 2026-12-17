import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';
import { CLINICAL_RELATIONS } from '@/lib/edition-extras';

export const dynamic = 'force-dynamic';

/**
 * One-file export of a patient's record: identity, visits, prescriptions,
 * invoices and the attachment index. Add `?files=1` to inline the attachment
 * binaries (base64) so the download is complete on its own.
 *
 * Every export is written to the audit log.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const includeFiles = req.nextUrl.searchParams.get('files') === '1';

  const patient: any = await prisma.patient.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
    include: {
      clinic: { select: { name: true, phone: true, address: true } },
      appointments: {
        where: { deletedAt: null },
        orderBy: [{ date: 'desc' }, { id: 'desc' }],
        include: { doctor: { select: { name: true, specialty: true } } },
      },
      ...(CLINICAL_RELATIONS as any),
      invoices: { where: { deletedAt: null }, orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }] },
      attachments: {
        where: { deletedAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true, kind: true, name: true, mimeType: true, notes: true, createdAt: true,
          ...(includeFiles ? { data: true } : {}),
        },
      },
    },
  });
  if (!patient) return bad('المريض غير موجود', 404);

  const payload = {
    format: 'noor-hms/patient-file@1',
    exportedAt: new Date().toISOString(),
    exportedBy: session.email,
    includesAttachmentFiles: includeFiles,
    clinic: patient.clinic,
    patient: {
      id: patient.id, name: patient.name, phone: patient.phone, email: patient.email,
      gender: patient.gender, birthDate: patient.birthDate, address: patient.address,
      notes: patient.notes, createdAt: patient.createdAt,
    },
    appointments: patient.appointments.map((a: any) => ({
      id: a.id, date: a.date, status: a.status, reason: a.reason, notes: a.notes,
      doctor: a.doctor.name, specialty: a.doctor.specialty,
    })),
    prescriptions: patient.prescriptions.map((p: any) => ({
      id: p.id, createdAt: p.createdAt, diagnosis: p.diagnosis,
      medications: p.medications, notes: p.notes, doctor: p.doctor.name,
    })),
    invoices: patient.invoices.map((i: any) => ({
      id: i.id, number: i.number, subtotalMinor: i.subtotalMinor,
      discountMinor: i.discountMinor, taxMinor: i.taxMinor,
      totalMinor: i.totalMinor, paidMinor: i.paidMinor,
      status: i.status, issuedAt: i.issuedAt, dueAt: i.dueAt,
    })),
    attachments: patient.attachments,
  };

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'EXPORT',
    entity: 'Patient',
    entityId: patient.id,
    patientId: patient.id,
    after: {
      includeFiles,
      counts: {
        appointments: payload.appointments.length,
        prescriptions: payload.prescriptions.length,
        invoices: payload.invoices.length,
        attachments: payload.attachments.length,
      },
    },
    ...requestMeta(req),
  });

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="noor-patient-${patient.id}-${stamp}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
