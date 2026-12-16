/** Edit a draft. The words change here, before anyone has put their name on them. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { editNotice } from '@/lib/lab/notices';

export const dynamic = 'force-dynamic';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const outcome = await editNotice(session.clinicId!, params.id, String(body?.body ?? ''));
  if (!outcome.ok) {
    const message =
      outcome.reason === 'NOT_FOUND' ? 'الرسالة غير موجودة'
        : outcome.reason === 'EMPTY' ? 'الرسالة فاضية'
          : 'الرسالة معتمدة — التعديل بعد الاعتماد مرفوض';
    return bad(message, outcome.reason === 'NOT_FOUND' ? 404 : 400);
  }
  return ok({ body: outcome.notice.body });
}
