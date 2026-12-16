/**
 * Record that an approved notice went out.
 *
 * The transport is not built yet, and that is deliberate: this endpoint is the record,
 * and it refuses unless the words still match the ones that were approved. When a
 * channel is added it calls this after the message is accepted, never before.
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { markSent } from '@/lib/lab/notices';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;

  const outcome = await markSent(session.clinicId!, params.id, session.userId!);
  if (!outcome.ok) {
    const message =
      outcome.reason === 'NOT_FOUND' ? 'الرسالة غير موجودة'
        : outcome.reason === 'BODY_CHANGED' ? 'نص الرسالة اتغير بعد الاعتماد — لازم اعتماد تاني'
          : outcome.reason === 'FILE_CHANGED' ? 'ملف التقرير اتغير بعد الاعتماد — لازم اعتماد تاني على الملف اللي هيخرج'
            : outcome.reason === 'RECIPIENT_CHANGED' ? 'المرسل إليه أو رقمه اتغير بعد الاعتماد — لازم اعتماد تاني'
            : 'الرسالة مش معتمدة';
    return bad(message, outcome.reason === 'NOT_FOUND' ? 404 : 400);
  }

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'LabNotice',
    entityId: params.id,
    after: { status: 'SENT' },
    ...requestMeta(req),
  });
  return ok({ status: outcome.notice.status });
}
