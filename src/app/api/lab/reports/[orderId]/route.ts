/**
 * Everything a printed report needs, in one answer.
 *
 * The letterhead comes from the clinic row, not from a constant: the lab's own name,
 * address and phone are what a patient carries away from the counter.
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { reportPayload } from '@/lib/lab/report-payload';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { orderId: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;

  const payload = await reportPayload(session.clinicId!, params.orderId);
  if (!payload) return bad('الطلب غير موجود', 404);
  return ok(payload);
}
