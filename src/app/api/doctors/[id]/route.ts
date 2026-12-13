import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, minorFromBody, ok } from '@/lib/api';

async function owned(id: string, clinicId: string) {
  return prisma.doctor.findFirst({ where: { id, clinicId } });
}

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

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!(await owned(params.id, session.clinicId!))) return bad('الطبيب غير موجود', 404);
  const body = await req.json().catch(() => ({}));
  const fee = minorFromBody(body, 'feeMinor', 'fee');
  if (!fee.ok) return bad(fee.error);
  const doctor = await prisma.doctor.update({
    where: { id: params.id },
    data: {
      ...(body.name != null && { name: body.name }),
      ...(body.specialty != null && { specialty: body.specialty }),
      ...(body.phone !== undefined && { phone: body.phone || null }),
      ...((body.fee != null || body.feeMinor != null) && { feeMinor: fee.minor }),
      ...(body.slotMinutes != null && { slotMinutes: Math.min(480, Math.max(5, Number(body.slotMinutes) || 20)) }),
      ...shareFields(body),
    },
  });
  return ok(doctor);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!(await owned(params.id, session.clinicId!))) return bad('الطبيب غير موجود', 404);
  await prisma.doctor.delete({ where: { id: params.id } });
  return ok({ done: true });
}
