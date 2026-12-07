import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { required } from '@/lib/validation';
import { startOfDay, endOfDay } from '@/lib/dates';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const status = req.nextUrl.searchParams.get('status');
  const day = req.nextUrl.searchParams.get('day');

  const where: any = { clinicId: cid, ...NOT_DELETED, patient: { deletedAt: null } };
  if (status) where.status = status;
  if (day) where.date = { gte: startOfDay(new Date(day)), lte: endOfDay(new Date(day)) };

  const appointments = await prisma.appointment.findMany({
    where, include: { patient: true, doctor: true }, orderBy: { date: 'desc' }, take: 200,
  });
  return ok(appointments.map(a => ({
    id: a.id, date: a.date, status: a.status, reason: a.reason,
    patientId: a.patientId, patient: a.patient.name,
    doctorId: a.doctorId, doctor: a.doctor.name,
  })));
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.patientId) || !required(body.doctorId) || !required(body.date)) {
    return bad('المريض والطبيب والتاريخ مطلوبون');
  }
  // ownership of referenced records
  const [p, d] = await Promise.all([
    prisma.patient.findFirst({ where: { id: body.patientId, clinicId: cid, ...NOT_DELETED } }),
    prisma.doctor.findFirst({ where: { id: body.doctorId, clinicId: cid } }),
  ]);
  if (!p || !d) return bad('مريض أو طبيب غير صالح');

  const appointment = await prisma.appointment.create({
    data: {
      clinicId: cid, patientId: body.patientId, doctorId: body.doctorId,
      date: new Date(body.date), reason: body.reason || null, notes: body.notes || null,
    },
  });

  await recordAudit({
    clinicId: cid,
    actor: userActor(session),
    action: 'CREATE',
    entity: 'Appointment',
    entityId: appointment.id,
    patientId: appointment.patientId,
    after: pickAuditFields('Appointment', appointment as unknown as Record<string, unknown>),
    ...requestMeta(req),
  });

  return ok(appointment);
}
