/**
 * Change a test.
 *
 * A change is recorded as an event with a date, not applied silently: the new value goes on
 * the test so the next order uses it, and the history keeps what it was, when the change
 * takes effect, who made it and why. A price change without a reason is refused.
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { changeTest, EDITABLE_FIELDS, type EditableField } from '@/lib/lab/catalogue';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('تعديل الكتالوج لمدير المعمل أو الطبيب', 403);

  const body = await req.json().catch(() => ({}));
  const field = String(body?.field ?? '') as EditableField;
  if (!EDITABLE_FIELDS.includes(field)) return bad('الحقل غير قابل للتعديل');

  const effectiveFrom = body?.effectiveFrom ? new Date(String(body.effectiveFrom)) : undefined;
  if (effectiveFrom && Number.isNaN(effectiveFrom.getTime())) return bad('تاريخ السريان غير صحيح');

  const outcome = await changeTest({
    clinicId: session.clinicId!,
    testId: params.id,
    field,
    value: body?.value ?? '',
    effectiveFrom,
    reason: body?.reason == null ? null : String(body.reason),
    changedById: session.userId!,
  });

  if (!outcome.ok) {
    const message =
      outcome.reason === 'NOT_FOUND' ? 'التحليل غير موجود'
        : outcome.reason === 'UNCHANGED' ? 'القيمة لم تتغير — لا يوجد تغيير يُسجَّل'
          : outcome.reason === 'REASON_REQUIRED' ? 'تغيير السعر لازم يكون معاه سبب'
            : outcome.reason === 'FUTURE_NOT_ALLOWED' ? 'لا تغيير بتاريخ سريان مستقبلي — يسري التغيير وقت تنفيذه'
            : outcome.reason === 'BAD_VALUE' ? 'القيمة غير صحيحة'
              : 'الحقل غير قابل للتعديل';
    return bad(message, outcome.reason === 'NOT_FOUND' ? 404 : 400);
  }

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'LabResult', // the catalogue shares the lab trail
    entityId: params.id,
    before: { [outcome.change.field]: outcome.change.oldValue },
    after: { [outcome.change.field]: outcome.change.newValue, effectiveFrom: outcome.change.effectiveFrom },
    ...requestMeta(req),
  });

  return ok({ change: outcome.change });
}
