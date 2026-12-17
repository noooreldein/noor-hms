/** A named person puts their name behind these exact words. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { approveNotice } from '@/lib/lab/notices';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('اعتماد الرسائل لمدير المعمل أو الطبيب', 403);

  const outcome = await approveNotice(session.clinicId!, params.id, {
    id: session.userId!,
    canApprove: session.role === 'OWNER' || session.role === 'DOCTOR',
  });
  if (!outcome.ok) {
    const message =
      outcome.reason === 'NOT_FOUND' ? 'الرسالة غير موجودة'
        : outcome.reason === 'BAD_STATE' ? 'الرسالة ليست في انتظار الاعتماد'
          : outcome.reason === 'EMPTY' ? 'الرسالة فاضية'
            : outcome.reason === 'NO_FILE' ? 'لازم ملف التقرير يتولّد ويترفق قبل الاعتماد'
              : 'لا يُسمح لك باعتماد هذه الرسالة';
    return bad(message, outcome.reason === 'NOT_FOUND' ? 404 : 400);
  }

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'LabNotice',
    entityId: params.id,
    after: { status: 'APPROVED' },
    ...requestMeta(req),
  });
  return ok({ status: outcome.notice.status });
}
