import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { changedFields, pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { normalizeDiagnoses, visitSummary } from '@/lib/visit-note';

/** One visit, for reading or for pulling forward into a new note. */
export async function GET(_req: NextRequest, { params }: { params: { id: string; visitId: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const visit = await prisma.visitNote.findFirst({
    where: { id: params.visitId, patientId: params.id, clinicId: session.clinicId!, deletedAt: null },
    include: {
      doctor: { select: { id: true, name: true, specialty: true } },
      prescription: { select: { id: true, diagnosis: true, medications: true, notes: true } },
    },
  });
  if (!visit) return bad('الزيارة غير موجودة', 404);
  return ok({ visit: { ...visit, summary: visitSummary(visit) } });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string; visitId: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  const existing = await prisma.visitNote.findFirst({
    where: { id: params.visitId, patientId: params.id, clinicId, deletedAt: null },
  });
  if (!existing) return bad('الزيارة غير موجودة', 404);

  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};

  if (body.complaint !== undefined) {
    const complaint = String(body.complaint ?? '').trim();
    if (!complaint) return bad('الشكوى مطلوبة');
    data.complaint = complaint;
  }
  if (body.examination !== undefined) data.examination = String(body.examination ?? '').trim() || null;
  if (body.plan !== undefined) data.plan = String(body.plan ?? '').trim() || null;
  if (body.diagnoses !== undefined) {
    const result = normalizeDiagnoses(body.diagnoses);
    if (!result.ok) return bad(result.error);
    data.diagnoses = result.diagnoses as unknown as never;
  }
  if (body.followUpAt !== undefined) {
    if (!body.followUpAt) data.followUpAt = null;
    else {
      const parsed = new Date(String(body.followUpAt));
      if (Number.isNaN(parsed.getTime())) return bad('تاريخ المتابعة غير صحيح');
      data.followUpAt = parsed;
    }
  }

  const visit = await prisma.visitNote.update({ where: { id: params.visitId }, data });

  const diff = changedFields(
    pickAuditFields('VisitNote', existing as unknown as Record<string, unknown>),
    pickAuditFields('VisitNote', visit as unknown as Record<string, unknown>),
  );
  await recordAudit({
    clinicId,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'VisitNote',
    entityId: visit.id,
    patientId: params.id,
    before: diff.before,
    after: diff.after,
    ...requestMeta(req),
  });

  return ok({ visit: { ...visit, summary: visitSummary(visit) } });
}
