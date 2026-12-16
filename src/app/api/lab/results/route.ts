/** Enter a result against an order line, and read the queue waiting to be signed. */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { resolvePolicy } from '@/lib/lab/policy-store';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { enterResult } from '@/lib/lab/orders';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/**
 * The authorisation queue: results that carry a value but no signature.
 *
 * The policy in force travels with the answer, because the person signing needs to
 * know whether they are allowed to sign their own work today.
 */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const status = (req.nextUrl.searchParams.get('status') ?? 'ENTERED').toUpperCase();
  const [rows, policy] = await Promise.all([
    prisma.labResult.findMany({
      where: { clinicId: session.clinicId!, status },
      orderBy: { enteredAt: 'asc' },
      take: 200,
      include: {
        patient: { select: { id: true, name: true } },
        orderLine: { include: { test: { select: { nameAr: true, section: true } }, order: { select: { priority: true } } } },
      },
    }),
    resolvePolicy(session.clinicId!),
  ]);

  // Whose work am I signing? The reviewer's first question, answered without opening
  // the result — and the range, because «منخفض» without «12 – 17» asks for trust.
  const enteredByIds = [...new Set(rows.map(r => r.enteredById).filter(Boolean))] as string[];
  const enterers = enteredByIds.length
    ? await prisma.user.findMany({ where: { id: { in: enteredByIds } }, select: { id: true, name: true } })
    : [];
  const entererName = new Map(enterers.map(u => [u.id, u.name]));

  return ok({
    policy,
    results: rows.map(r => ({
      id: r.id,
      patientName: r.patient.name,
      testName: r.orderLine.test.nameAr,
      section: r.orderLine.test.section,
      priority: r.orderLine.order.priority,
      value: r.valueNumeric != null ? `${r.valueNumeric}` : r.valueText,
      unit: r.unit,
      flag: r.flag,
      enteredById: r.enteredById,
      enteredByName: r.enteredById ? entererName.get(r.enteredById) ?? null : null,
      rangeLow: r.rangeLow,
      rangeHigh: r.rangeHigh,
      enteredAt: r.enteredAt,
      waitingMinutes: r.enteredAt ? Math.max(0, Math.round((Date.now() - r.enteredAt.getTime()) / 60000)) : null,
      isMine: r.enteredById === session.userId,
    })),
  });
}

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
