import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { ok } from '@/lib/api';

/** My prescriptions — the EHR view of everything doctors gave me. */
export async function GET() {
  const { session, error } = await requirePatient();
  if (error) return error;

  const prescriptions = await prisma.prescription.findMany({
    where: { patient: { patientUserId: session.userId }, deletedAt: null },
    include: {
      doctor: { select: { name: true, specialty: true } },
      clinic: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return ok(prescriptions.map(p => ({
    id: p.id, createdAt: p.createdAt, diagnosis: p.diagnosis,
    medications: p.medications, notes: p.notes,
    doctor: p.doctor.name, specialty: p.doctor.specialty, clinic: p.clinic.name,
  })));
}
