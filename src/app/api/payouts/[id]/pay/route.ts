import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { ShareError, payPayout } from '@/lib/doctor-share';

/** Mark a payout as paid, once the money actually left the clinic. */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يصرف مستخلصات', 403);
  try {
    const result = await payPayout({ clinicId: session.clinicId!, payoutId: params.id });
    return ok(result);
  } catch (e) {
    if (e instanceof ShareError) return bad(e.message, 404);
    throw e;
  }
}
