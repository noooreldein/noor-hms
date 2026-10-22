import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

const MAX_BYTES = 3 * 1024 * 1024; // 3MB
const KINDS = ['LAB', 'IMAGING', 'REPORT'];

/** List a patient's medical attachments (metadata only). */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const patient = await prisma.patient.findFirst({
    where: { id: params.id, clinicId: session.clinicId! },
  });
  if (!patient) return bad('المريض غير موجود', 404);

  const attachments = await prisma.medicalAttachment.findMany({
    where: { patientId: params.id },
    select: { id: true, kind: true, name: true, mimeType: true, notes: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  return ok(attachments);
}

/** Upload a lab result / imaging report as base64. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const patient = await prisma.patient.findFirst({
    where: { id: params.id, clinicId: session.clinicId! },
  });
  if (!patient) return bad('المريض غير موجود', 404);

  const body = await req.json().catch(() => null);
  if (!body?.name || !body?.data) return bad('الاسم والملف مطلوبان');
  if (!KINDS.includes(body.kind)) return bad('نوع غير صالح');
  const approxBytes = (body.data.length * 3) / 4;
  if (approxBytes > MAX_BYTES) return bad('الملف كبير — الحد ٣ ميجابايت');
  if (!/^data:image\/(png|jpe?g|webp);base64,|^data:application\/pdf;base64,/.test(body.data)) {
    return bad('صيغة غير مدعومة — صورة أو PDF فقط');
  }
  const [meta, b64] = body.data.split(',');
  const mimeType = meta.slice(5, -7);

  const attachment = await prisma.medicalAttachment.create({
    data: {
      patientId: params.id, kind: body.kind, name: body.name,
      mimeType, data: b64, notes: body.notes || null,
    },
    select: { id: true, kind: true, name: true, mimeType: true, notes: true, createdAt: true },
  });
  return ok(attachment);
}
