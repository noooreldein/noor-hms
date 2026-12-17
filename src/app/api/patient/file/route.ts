import { prisma } from '@/lib/db';
import { CLINICAL_RELATIONS } from '@/lib/edition-extras';
import { requirePatient } from '@/lib/patient-auth';
import { ok } from '@/lib/api';

/** The patient's own medical file across all clinics. */
export async function GET() {
  const { session, error } = await requirePatient();
  if (error) return error;

  // the include carries the edition's clinical relations, so the row type is
  // read loosely here: the lab's version of them is empty
  const records = (await prisma.patient.findMany({
    where: { patientUserId: session.userId, deletedAt: null },
    include: {
      appointments: {
        where: { deletedAt: null },
        orderBy: [{ date: 'desc' }, { id: 'desc' }],
        include: { doctor: { select: { name: true } }, clinic: { select: { name: true } } },
      },
      ...(CLINICAL_RELATIONS as any),
    } as any,
  })) as any[];

  const visits: any[] = [];
  const prescriptions: any[] = [];
  for (const r of records) {
    ((r.appointments ?? []) as any[]).forEach((a: any) => visits.push({
      id: a.id, date: a.date, status: a.status, reason: a.reason,
      doctor: a.doctor.name, clinic: a.clinic.name,
    }));
    ((r as any).prescriptions ?? []).forEach((p: any) => prescriptions.push({
      id: p.id, diagnosis: p.diagnosis, medications: p.medications, notes: p.notes,
      createdAt: p.createdAt, doctor: p.doctor.name, clinic: p.clinic.name,
    }));
  }
  visits.sort((a, b) => +new Date(b.date) - +new Date(a.date));
  prescriptions.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  const attachments = await prisma.medicalAttachment.findMany({
    where: { patient: { patientUserId: session.userId }, deletedAt: null },
    select: { id: true, kind: true, name: true, mimeType: true, notes: true, createdAt: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });

  return ok({ visits, prescriptions, attachments });
}
