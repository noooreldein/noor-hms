import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, readPage, pageEnvelope } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { normalizeDiagnoses, visitSummary, type Diagnosis } from '@/lib/visit-note';

const patientWhere = (id: string, clinicId: string) => ({ id, clinicId, ...NOT_DELETED });

/** Visit history, newest first. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  const patient = await prisma.patient.findFirst({ where: patientWhere(params.id, clinicId) });
  if (!patient) return bad('المريض غير موجود', 404);

  const page = readPage(req);
  const where = { patientId: params.id, clinicId, deletedAt: null };
  const [visits, total] = await Promise.all([
    prisma.visitNote.findMany({
      where, orderBy: [{ noteDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        doctor: { select: { id: true, name: true, specialty: true } },
        prescription: { select: { id: true, diagnosis: true, medications: true } },
        appointment: { select: { id: true, date: true } },
      },
      skip: page.skip, take: page.take,
    }),
    prisma.visitNote.count({ where }),
  ]);

  return ok({
    visits: visits.map(v => ({ ...v, summary: visitSummary(v) })),
    total, page: page.page, pageSize: page.pageSize, hasMore: page.skip + visits.length < total,
  });
}

/**
 * Write a visit note. `copyFromId` pulls a previous visit forward: anything the
 * caller leaves out is taken from that visit, and the new note records where it
 * came from.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  const patient = await prisma.patient.findFirst({ where: patientWhere(params.id, clinicId) });
  if (!patient) return bad('المريض غير موجود', 404);

  const body = await req.json().catch(() => null);
  if (!body) return bad('بيانات الزيارة مطلوبة');

  const doctorId = String(body.doctorId ?? '');
  const doctor = doctorId
    ? await prisma.doctor.findFirst({ where: { id: doctorId, clinicId } })
    : null;
  if (!doctor) return bad('اختر الطبيب');

  let appointmentId: string | null = body.appointmentId ? String(body.appointmentId) : null;
  let appointmentDate: Date | null = null;
  if (appointmentId) {
    const appointment = await prisma.appointment.findFirst({
      where: { id: appointmentId, clinicId, patientId: params.id, deletedAt: null },
    });
    if (!appointment) return bad('الموعد غير موجود لهذا المريض');
    appointmentDate = appointment.date;
    const taken = await prisma.visitNote.findFirst({ where: { appointmentId, deletedAt: null } });
    if (taken) return bad('الموعد له زيارة مسجلة بالفعل');
  } else {
    appointmentId = null;
  }

  // pull a previous visit forward
  let source: {
    complaint: string; examination: string | null; diagnoses: unknown; plan: string | null;
    followUpAt: Date | null; prescriptionId: string | null;
  } | null = null;
  const copyFromId = body.copyFromId ? String(body.copyFromId) : null;
  if (copyFromId) {
    source = await prisma.visitNote.findFirst({
      where: { id: copyFromId, clinicId, patientId: params.id, deletedAt: null },
      select: { complaint: true, examination: true, diagnoses: true, plan: true, followUpAt: true, prescriptionId: true },
    });
    if (!source) return bad('الزيارة السابقة غير موجودة');
  }

  // The clinical date, never the insertion time. A note written from an appointment
  // happened on that appointment's day; a note written without one is dated by the desk,
  // which may correct it with noteDate.
  const noteDate = body.noteDate
    ? new Date(String(body.noteDate))
    : appointmentDate ?? new Date();
  if (Number.isNaN(noteDate.getTime())) return bad('تاريخ الزيارة غير صالح');

  const complaint = String(body.complaint ?? source?.complaint ?? '').trim();
  if (!complaint) return bad('الشكوى مطلوبة');

  const diagnosesResult = normalizeDiagnoses(body.diagnoses ?? source?.diagnoses ?? []);
  if (!diagnosesResult.ok) return bad(diagnosesResult.error);

  const examination = body.examination !== undefined
    ? (String(body.examination ?? '').trim() || null)
    : (source?.examination ?? null);
  const plan = body.plan !== undefined ? (String(body.plan ?? '').trim() || null) : (source?.plan ?? null);

  let followUpAt: Date | null = null;
  const followUpRaw = body.followUpAt !== undefined ? body.followUpAt : source?.followUpAt;
  if (followUpRaw) {
    const parsed = new Date(String(followUpRaw));
    if (Number.isNaN(parsed.getTime())) return bad('تاريخ المتابعة غير صحيح');
    followUpAt = parsed;
  }

  let prescriptionId: string | null = body.prescriptionId ? String(body.prescriptionId) : null;
  if (prescriptionId) {
    const prescription = await prisma.prescription.findFirst({
      where: { id: prescriptionId, clinicId, patientId: params.id, ...NOT_DELETED },
    });
    if (!prescription) return bad('الروشتة غير موجودة لهذا المريض');
    const linked = await prisma.visitNote.findFirst({ where: { prescriptionId, deletedAt: null } });
    if (linked) return bad('الروشتة مرتبطة بزيارة أخرى');
  } else if (source?.prescriptionId) {
    // a prescription is a document for one visit; never share it across two
    prescriptionId = null;
  }

  const note = await prisma.visitNote.create({
    data: {
      clinicId,
      patientId: params.id,
      doctorId,
      appointmentId,
      noteDate,
      complaint,
      examination,
      diagnoses: diagnosesResult.diagnoses as unknown as never,
      plan,
      followUpAt,
      prescriptionId,
      copiedFromId: copyFromId,
      createdById: session.userId,
    },
  });

  await recordAudit({
    clinicId,
    actor: userActor(session),
    action: 'CREATE',
    entity: 'VisitNote',
    entityId: note.id,
    patientId: params.id,
    after: pickAuditFields('VisitNote', note as unknown as Record<string, unknown>),
    ...requestMeta(req),
  });

  return ok({ visit: { ...note, diagnoses: diagnosesResult.diagnoses as Diagnosis[], summary: visitSummary(note) } });
}
