import { NextRequest } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, readPage, pageEnvelope } from '@/lib/api';
import { required } from '@/lib/validation';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { preparePrescription } from '@/lib/prescriptions';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const patientId = req.nextUrl.searchParams.get('patientId');
  const where: any = { clinicId: session.clinicId!, ...NOT_DELETED, patient: { deletedAt: null } };
  if (patientId) where.patientId = patientId;
  const page = readPage(req);
  const [prescriptions, total] = await Promise.all([
    prisma.prescription.findMany({
      where, include: { patient: true, doctor: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: page.skip, take: page.take,
    }),
    prisma.prescription.count({ where }),
  ]);
  return ok(pageEnvelope(prescriptions.map(p => ({
    id: p.id, createdAt: p.createdAt, diagnosis: p.diagnosis,
    medications: p.medications, notes: p.notes,
    patientId: p.patientId, doctorId: p.doctorId,
    patient: p.patient.name, doctor: p.doctor.name,
  })), total, page));
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.patientId) || !required(body.doctorId) || !required(body.diagnosis)) {
    return bad('المريض والطبيب والتشخيص مطلوبون');
  }
  // each line is resolved against the shelf before it is stored: an expired
  // batch is refused here, in the same words the dispensing counter uses
  const prepared = await preparePrescription(cid, body.medications);
  if (!prepared.ok) return bad(prepared.error, prepared.code === 'EXPIRED' ? 409 : 400);

  const [p, d] = await Promise.all([
    prisma.patient.findFirst({ where: { id: body.patientId, clinicId: cid, ...NOT_DELETED } }),
    prisma.doctor.findFirst({ where: { id: body.doctorId, clinicId: cid } }),
  ]);
  if (!p || !d) return bad('مريض أو طبيب غير صالح');

  const prescription = await prisma.prescription.create({
    data: {
      clinicId: cid, patientId: body.patientId, doctorId: body.doctorId,
      diagnosis: body.diagnosis, medications: prepared.medications as unknown as Prisma.InputJsonValue, notes: body.notes || null,
    },
  });

  await recordAudit({
    clinicId: cid,
    actor: userActor(session),
    action: 'CREATE',
    entity: 'Prescription',
    entityId: prescription.id,
    patientId: prescription.patientId,
    after: pickAuditFields('Prescription', prescription as unknown as Record<string, unknown>),
    ...requestMeta(req),
  });

  return ok({ ...prescription, warnings: prepared.warnings });
}
