/** Sign a result out, under whatever policy the lab is running. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { authoriseResult } from '@/lib/lab/orders';
import { resolvePolicy } from '@/lib/lab/policy-store';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('الاعتماد لمدير المعمل أو الطبيب', 403);

  const policy = await resolvePolicy(session.clinicId!);
  const outcome = await authoriseResult(
    session.clinicId!,
    params.id,
    { id: session.userId!, canAuthorise: session.role === 'OWNER' || session.role === 'DOCTOR' },
    policy,
  );

  if (!outcome.ok) {
    const message =
      outcome.reason === 'SAME_PERSON' ? 'السياسة الحالية بتطلب شخص تاني يعتمد النتيجة'
        : outcome.reason === 'NOT_ALLOWED' ? 'لا يُسمح لك باعتماد نتيجة'
          : outcome.reason === 'NOT_ENTERED' ? 'لا تحمل النتيجة قيمة بعد'
            : outcome.reason === 'BAD_STATE' ? 'النتيجة معتمدة أو مُفرجة بالفعل'
              : 'النتيجة غير موجودة';
    return bad(message, outcome.reason === 'NOT_FOUND' ? 404 : 400);
  }

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'LabResult',
    entityId: params.id,
    after: { status: 'AUTHORISED', policy },
    ...requestMeta(req),
  });
  return ok({ status: outcome.status, policy });
}
