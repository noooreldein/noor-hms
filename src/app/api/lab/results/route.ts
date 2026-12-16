/** Enter a result against an order line. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { enterResult } from '@/lib/lab/orders';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const orderLineId = String(body?.orderLineId ?? '');
  if (!orderLineId) return bad('مطلوب بند الطلب');

  const raw = body?.valueNumeric;
  const valueNumeric = raw === '' || raw == null ? null : Number(raw);
  if (valueNumeric != null && !Number.isFinite(valueNumeric)) return bad('القيمة لازم تكون رقم');

  try {
    const { result, flag, delta } = await enterResult(session.clinicId!, {
      orderLineId,
      valueNumeric,
      valueText: body?.valueText == null ? null : String(body.valueText),
      comment: body?.comment == null ? null : String(body.comment),
      enteredById: session.userId!,
    });

    await recordAudit({
      clinicId: session.clinicId!,
      actor: userActor(session),
      action: 'UPDATE',
      entity: 'LabResult',
      entityId: result.id,
      after: { value: result.valueNumeric ?? result.valueText, flag, delta },
      ...requestMeta(req),
    });

    return ok({ result, flag, delta });
  } catch (e: any) {
    return bad(e?.message ?? 'تعذر حفظ النتيجة', 400);
  }
}
