import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';
import { StockError, voidDispense } from '@/lib/pharmacy';

/** Cancel a dispense and put the boxes back on the shelf. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => ({}));

  try {
    const result = await voidDispense({
      clinicId: cid,
      dispenseId: params.id,
      reason: body?.reason || null,
      userId: session.userId,
    });
    const after = await prisma.dispense.findUnique({ where: { id: params.id } });
    await recordAudit({
      clinicId: cid,
      actor: userActor(session),
      action: 'UPDATE',
      entity: 'Dispense',
      entityId: params.id,
      patientId: after?.patientId ?? null,
      after: after ?? { voidedAt: new Date() },
      ...requestMeta(req),
    });
    return ok(result);
  } catch (e) {
    if (e instanceof StockError) return bad(e.message, e.code === 'NOT_FOUND' ? 404 : 400);
    throw e;
  }
}
