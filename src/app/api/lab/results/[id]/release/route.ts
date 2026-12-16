/** Release a result to the patient. Refused while a critical alert is open. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { releaseResult } from '@/lib/lab/orders';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('الإفراج لمدير المعمل أو الطبيب', 403);

  const outcome = await releaseResult(session.clinicId!, params.id);
  if (!outcome.ok) {
    const message =
      outcome.reason === 'BLOCKED_BY_ALERT'
        ? 'فيه قيمة حرجة مفتوحة — لازم حد يتأكد إن الدكتور اتصل قبل الإفراج'
        : outcome.reason === 'BAD_STATE' ? 'النتيجة لازم تتعتمد الأول'
          : 'النتيجة غير موجودة';
    return bad(message, outcome.reason === 'NOT_FOUND' ? 404 : 400);
  }

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'LabResult',
    entityId: params.id,
    after: { status: 'RELEASED' },
    ...requestMeta(req),
  });
  return ok({ status: outcome.status });
}
