import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { ok } from '@/lib/api';

/** The patient's own medical file across all clinics. */
export async function GET() {
  const { session, error } = await requirePatient();
  if (error) return error;

  const records = await prisma.patient.findMany({
    where: { patientUserId: session.userId, deletedAt: null },
    include: {
      appointments: {
        where: { deletedAt: null },
        orderBy: { date: 'desc' },
        include: { doctor: { select: { name: true } }, clinic: { select: { name: true } } },
      },
      prescriptions: {
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        include: { doctor: { select: { name: true } }, clinic: { select: { name: true } } },
      },
    },
  });

  const visits: any[] = [];
  const prescriptions: any[] = [];
  for (const r of records) {
    r.appointments.forEach(a => visits.push({
      id: a.id, date: a.date, status: a.status, reason: a.reason,
      doctor: a.doctor.name, clinic: a.clinic.name,
    }));
    r.prescriptions.forEach(p => prescriptions.push({
      id: p.id, diagnosis: p.diagnosis, medications: p.medications, notes: p.notes,
      createdAt: p.createdAt, doctor: p.doctor.name, clinic: p.clinic.name,
    }));
  }
  visits.sort((a, b) => +new Date(b.date) - +new Date(a.date));
  prescriptions.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  const attachments = await prisma.medicalAttachment.findMany({
    where: { patient: { patientUserId: session.userId }, deletedAt: null },
    select: { id: true, kind: true, name: true, mimeType: true, notes: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  return ok({ visits, prescriptions, attachments });
}
