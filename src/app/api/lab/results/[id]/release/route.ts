/**
 * Release a result to the patient.
 *
 * Never refused by the software on the strength of a flag: the person releasing is the
 * one who decides whether a critical value has been dealt with, and their name is on
 * the release. An unacknowledged critical value comes back in the answer so the screen
 * can say so before and after the button is pressed.
 */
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
      outcome.reason === 'BAD_STATE' ? 'النتيجة لازم تتعتمد الأول'
        : 'النتيجة غير موجودة';
    return bad(message, outcome.reason === 'NOT_FOUND' ? 404 : 400);
  }

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'LabResult',
    entityId: params.id,
    after: { status: 'RELEASED', openCriticalAlerts: outcome.openAlerts ?? 0 },
    ...requestMeta(req),
  });
  return ok({
    status: outcome.status,
    // the screen says it out loud rather than the server refusing quietly
    openCriticalAlerts: outcome.openAlerts ?? 0,
    warning: (outcome.openAlerts ?? 0) > 0
      ? 'النتيجة اترفعت وفيه قيمة حرجة لسه محدش سجل إن الدكتور اتصل بيها'
      : null,
  });
}
