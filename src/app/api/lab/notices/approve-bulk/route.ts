/**
 * Approving a day's notices at once.
 *
 * Bulk approval is allowed because a lab approves a batch; silent sending is not. So this
 * takes an explicit list of ids — the list the approver was shown — and answers per id, so
 * one refusal (no file attached, already approved) does not hide behind the others.
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { approveNotice } from '@/lib/lab/notices';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('اعتماد الرسائل لمدير المعمل أو الطبيب', 403);

  const body = await req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body?.ids) ? body.ids.map(String) : [];
  if (!ids.length) return bad('مطلوب اختيار رسالة واحدة على الأقل');

  const results = [];
  for (const id of ids) {
    const outcome = await approveNotice(session.clinicId!, id, {
      id: session.userId!,
      canApprove: session.role === 'OWNER' || session.role === 'DOCTOR',
    });
    results.push({ id, ...outcome });
    if (outcome.ok) {
      await recordAudit({
        clinicId: session.clinicId!,
        actor: userActor(session),
        action: 'UPDATE',
        entity: 'LabNotice',
        entityId: id,
        after: { status: 'APPROVED', bulk: true },
        ...requestMeta(req),
      });
    }
  }

  return ok({
    approved: results.filter(r => r.ok).length,
    refused: results.filter(r => !r.ok).length,
    results,
  });
}
