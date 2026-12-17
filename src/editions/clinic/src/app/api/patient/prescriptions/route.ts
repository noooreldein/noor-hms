import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { ok, readPage, pageEnvelope } from '@/lib/api';

/** My prescriptions — the EHR view of everything doctors gave me. */
export async function GET(req: NextRequest) {
  const { session, error } = await requirePatient();
  if (error) return error;

  const page = readPage(req);
  const where = { patient: { patientUserId: session.userId }, deletedAt: null };
  const [prescriptions, total] = await Promise.all([
    prisma.prescription.findMany({
      where,
      include: {
        doctor: { select: { name: true, specialty: true } },
        clinic: { select: { name: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: page.skip, take: page.take,
    }),
    prisma.prescription.count({ where }),
  ]);

  return ok(pageEnvelope(prescriptions.map(p => ({
    id: p.id, createdAt: p.createdAt, diagnosis: p.diagnosis,
    medications: p.medications, notes: p.notes,
    doctor: p.doctor.name, specialty: p.doctor.specialty, clinic: p.clinic.name,
  })), total, page));
}
