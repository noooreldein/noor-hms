/**
 * Money in: one payment, one receipt.
 *
 * The invoice closes when its payments equal what the patient owes, and an overpayment is refused
 * here rather than parked as a credit the system does not model.
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { recordPayment } from '@/lib/lab/billing';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  try {
    const result = await recordPayment(session.clinicId!, params.id, {
      amountMinor: Number(body?.amountMinor ?? 0),
      method: body?.method ? String(body.method) : 'CASH',
      receivedById: session.userId ?? null,
      receivedByName: session.email ?? null,
      note: body?.note ? String(body.note) : null,
    });
    await recordAudit({
      clinicId: session.clinicId!,
      actor: userActor(session),
      action: 'CREATE',
      entity: 'LabPayment',
      entityId: result.payment.id,
      after: { receiptNo: result.payment.receiptNo, amountMinor: result.payment.amountMinor, method: result.payment.method },
      ...requestMeta(req),
    });
    return ok(result);
  } catch (e: any) {
    return bad(e?.message ?? 'مش قادر أسجل الدفعة');
  }
}
