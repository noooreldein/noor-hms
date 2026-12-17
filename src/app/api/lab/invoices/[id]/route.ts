/**
 * One bill: what was ordered, what it costs, who pays what, and what has come in.
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { invoiceDetail, setShares } from '@/lib/lab/billing';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const invoice = await invoiceDetail(session.clinicId!, params.id);
  if (!invoice) return bad('الفاتورة غير موجودة', 404);
  return ok({ invoice });
}

/** Change who pays what. Refused once money has been taken against the old split. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('توزيع الفاتورة لمدير المعمل أو الطبيب', 403);

  const body = await req.json().catch(() => ({}));
  try {
    const before = await invoiceDetail(session.clinicId!, params.id);
    const invoice = await setShares(session.clinicId!, params.id, {
      patientShareMinor: Number(body?.patientShareMinor ?? 0),
      payerShareMinor: Number(body?.payerShareMinor ?? 0),
      payerId: body?.payerId ? String(body.payerId) : null,
      payerName: body?.payerName ? String(body.payerName).trim() : null,
    });
    await recordAudit({
      clinicId: session.clinicId!,
      actor: userActor(session),
      action: 'UPDATE',
      entity: 'LabInvoice',
      entityId: invoice.id,
      before: before ? { patientShareMinor: before.patientShareMinor, payerShareMinor: before.payerShareMinor } : undefined,
      after: { patientShareMinor: invoice.patientShareMinor, payerShareMinor: invoice.payerShareMinor },
      ...requestMeta(req),
    });
    return ok({ invoice: await invoiceDetail(session.clinicId!, invoice.id) });
  } catch (e: any) {
    return bad(e?.message ?? 'مش قادر أحفظ التوزيع');
  }
}
