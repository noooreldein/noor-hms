/** Take a notice back before it goes out. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { cancelNotice } from '@/lib/lab/notices';

export const dynamic = 'force-dynamic';

export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const outcome = await cancelNotice(session.clinicId!, params.id, session.userId!);
  if (!outcome.ok) {
    return bad(outcome.reason === 'NOT_FOUND' ? 'الرسالة غير موجودة' : 'الرسالة خرجت أو ملغاة بالفعل', outcome.reason === 'NOT_FOUND' ? 404 : 400);
  }
  return ok({ status: outcome.notice.status });
}
