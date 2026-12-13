import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, minorFromBody, ok, clinicOf, readPage, pageEnvelope } from '@/lib/api';
import { required } from '@/lib/validation';

/** The share rule: basis points of what was collected, and a fee per visit. */
function shareFields(body: any) {
  const out: Record<string, number> = {};
  if (body?.shareBp != null) {
    const bp = Number(body.shareBp);
    if (Number.isFinite(bp) && bp >= 0 && bp <= 10_000) out.shareBp = Math.trunc(bp);
  }
  const fee = minorFromBody(body ?? {}, 'visitFeeMinor', 'visitFee');
  if (fee.ok && (body?.visitFee != null || body?.visitFeeMinor != null)) out.visitFeeMinor = fee.minor;
  return out;
}

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const page = readPage(req);
  const where = { clinicId: session.clinicId! };
  const [rows, total] = await Promise.all([
    prisma.doctor.findMany({ where, orderBy: { createdAt: 'desc' }, skip: page.skip, take: page.take }),
    prisma.doctor.count({ where }),
  ]);
  return ok(pageEnvelope(rows, total, page));
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.name) || !required(body.specialty)) return bad('الاسم والتخصص مطلوبان');

  const clinic = await clinicOf(cid);
  const fee = minorFromBody(body, 'feeMinor', 'fee');
  if (!fee.ok) return bad(fee.error);

  const doctor = await prisma.doctor.create({
    data: {
      clinicId: cid, name: body.name, specialty: body.specialty,
      phone: body.phone || null, feeMinor: fee.minor,
      ...(body.slotMinutes != null && { slotMinutes: Math.min(480, Math.max(5, Number(body.slotMinutes) || 20)) }),
      ...shareFields(body),
    },
  });
  return ok(doctor);
}
