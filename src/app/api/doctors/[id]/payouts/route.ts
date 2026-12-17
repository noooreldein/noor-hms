import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { ShareError, createPayout } from '@/lib/doctor-share';

/** Raise the doctor's payout for a period from the visits and the money collected. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('لا يُسمح للمساعد بإعداد المستخلصات', 403);
  const body = await req.json().catch(() => null);
  const periodStart = new Date(String(body?.periodStart ?? ''));
  const periodEnd = new Date(String(body?.periodEnd ?? ''));
  if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) {
    return bad('الفترة غير صالحة');
  }
  try {
    const payout = await createPayout({
      clinicId: session.clinicId!,
      doctorId: params.id,
      periodStart,
      periodEnd,
      adjustmentsMinor: Number(body?.adjustmentsMinor ?? 0),
      note: body?.note ?? null,
      userId: session.userId,
    });
    return ok({ payout });
  } catch (e) {
    if (e instanceof ShareError) return bad(e.message, e.code === 'NOT_FOUND' ? 404 : 409);
    throw e;
  }
}
