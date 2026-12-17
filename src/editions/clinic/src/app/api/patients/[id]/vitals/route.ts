import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, readPage, pageEnvelope } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { VITAL_DEFINITIONS, buildVitalTrends, isVitalType, validateVital } from '@/lib/vitals';

/** Every reading plus the newest one per type and its short trend. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  const patient = await prisma.patient.findFirst({
    where: { id: params.id, clinicId, ...NOT_DELETED },
  });
  if (!patient) return bad('المريض غير موجود', 404);

  const page = readPage(req, 100);
  const where = { patientId: params.id, clinicId, deletedAt: null };
  const [readings, total] = await Promise.all([
    prisma.vital.findMany({
      where, orderBy: [{ measuredAt: 'desc' }, { id: 'desc' }], skip: page.skip, take: page.take,
    }),
    prisma.vital.count({ where }),
  ]);

  return ok({
    readings,
    total, page: page.page, pageSize: page.pageSize, hasMore: page.skip + readings.length < total,
    trends: buildVitalTrends(readings.map(r => ({
      id: r.id,
      type: r.type,
      value: r.value,
      value2: r.value2,
      unit: r.unit,
      measuredAt: r.measuredAt,
    }))),
  });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  const patient = await prisma.patient.findFirst({
    where: { id: params.id, clinicId, ...NOT_DELETED },
  });
  if (!patient) return bad('المريض غير موجود', 404);

  const body = await req.json().catch(() => null);
  if (!body) return bad('بيانات القياس مطلوبة');
  const type = body.type;
  if (!isVitalType(type)) return bad('نوع القياس غير معروف');

  const check = validateVital({
    type,
    value: Number(body.value),
    value2: body.value2 == null || body.value2 === '' ? null : Number(body.value2),
  });
  if (!check.ok) return bad(check.error);

  let measuredAt = new Date();
  if (body.measuredAt) {
    const parsed = new Date(String(body.measuredAt));
    if (Number.isNaN(parsed.getTime())) return bad('وقت القياس غير صحيح');
    measuredAt = parsed;
  }

  const definition = VITAL_DEFINITIONS[type];
  const vital = await prisma.vital.create({
    data: {
      clinicId,
      patientId: params.id,
      type,
      value: Number(body.value),
      value2: body.value2 == null || body.value2 === '' ? null : Number(body.value2),
      unit: String(body.unit ?? definition.unit),
      measuredAt,
      inRange: check.flags.length === 0,
      flags: check.flags,
      recordedById: session.userId,
    },
  });

  await recordAudit({
    clinicId,
    actor: userActor(session),
    action: 'CREATE',
    entity: 'Vital',
    entityId: vital.id,
    patientId: params.id,
    after: pickAuditFields('Vital', vital as unknown as Record<string, unknown>),
    ...requestMeta(req),
  });

  return ok({ vital, flags: check.flags });
}
