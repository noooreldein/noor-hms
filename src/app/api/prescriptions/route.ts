import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, clinicOf } from '@/lib/api';
import { checkLimit } from '@/lib/plans';
import { required } from '@/lib/validation';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const patientId = req.nextUrl.searchParams.get('patientId');
  const where: any = { clinicId: session.clinicId! };
  if (patientId) where.patientId = patientId;
  const prescriptions = await prisma.prescription.findMany({
    where, include: { patient: true, doctor: true }, orderBy: { createdAt: 'desc' }, take: 200,
  });
  return ok(prescriptions.map(p => ({
    id: p.id, createdAt: p.createdAt, diagnosis: p.diagnosis,
    medications: p.medications, notes: p.notes,
    patient: p.patient.name, doctor: p.doctor.name,
  })));
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.patientId) || !required(body.doctorId) || !required(body.diagnosis)) {
    return bad('المريض والطبيب والتشخيص مطلوبون');
  }
  if (!Array.isArray(body.medications) || !body.medications.length) {
    return bad('أضف دواءً واحداً على الأقل');
  }

  const clinic = await clinicOf(cid);
  const count = await prisma.prescription.count({ where: { clinicId: cid } });
  const limit = checkLimit(clinic!.plan, 'prescriptions', count);
  if (!limit.ok) return bad(limit.message!, 402);

  const [p, d] = await Promise.all([
    prisma.patient.findFirst({ where: { id: body.patientId, clinicId: cid } }),
    prisma.doctor.findFirst({ where: { id: body.doctorId, clinicId: cid } }),
  ]);
  if (!p || !d) return bad('مريض أو طبيب غير صالح');

  const prescription = await prisma.prescription.create({
    data: {
      clinicId: cid, patientId: body.patientId, doctorId: body.doctorId,
      diagnosis: body.diagnosis, medications: body.medications, notes: body.notes || null,
    },
  });
  return ok(prescription);
}
