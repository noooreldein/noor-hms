import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { required } from '@/lib/validation';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';

/**
 * Patient list. Deleted (soft-deleted) records are only returned when the
 * caller asks for them explicitly, which is how the restore screen works.
 */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const q = req.nextUrl.searchParams.get('q')?.trim();
  const deleted = req.nextUrl.searchParams.get('deleted') === '1';
  const patients = await prisma.patient.findMany({
    where: {
      clinicId: session.clinicId!,
      ...(deleted ? { deletedAt: { not: null } } : NOT_DELETED),
      ...(q ? { OR: [{ name: { contains: q } }, { phone: { contains: q } }] } : {}),
    },
    orderBy: deleted ? { deletedAt: 'desc' } : { createdAt: 'desc' },
  });
  return ok(patients);
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.name)) return bad('اسم المريض مطلوب');

  const patient = await prisma.patient.create({
    data: {
      clinicId: cid,
      name: body.name, phone: body.phone ?? '',
      email: body.email || null, gender: body.gender || null,
      birthDate: body.birthDate ? new Date(body.birthDate) : null,
      address: body.address || null, notes: body.notes || null,
    },
  });

  await recordAudit({
    clinicId: cid,
    actor: userActor(session),
    action: 'CREATE',
    entity: 'Patient',
    entityId: patient.id,
    patientId: patient.id,
    after: pickAuditFields('Patient', patient as unknown as Record<string, unknown>),
    ...requestMeta(req),
  });

  return ok(patient);
}
