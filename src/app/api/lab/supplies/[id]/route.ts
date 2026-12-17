/** One item on the shelf: its lots, and the movements that moved them. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, failed, ok } from '@/lib/api';
import { prisma } from '@/lib/db';
import { consume, getSupply, moveStock, receiveLot } from '@/lib/lab/supplies';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const supply = await getSupply(session.clinicId!, params.id);
  if (!supply) return bad('الصنف غير موجود', 404);
  return ok(supply);
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  try {
    const body = await req.json();
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
    const byName = user?.name ?? null;
    const action = String(body.action ?? '');

    if (action === 'receive') {
      return ok(await receiveLot(clinicId, params.id, { ...body, byName }));
    }
    if (action === 'consume') {
      return ok(await consume(clinicId, String(body.lotId ?? ''), { quantity: body.quantity, note: body.note ?? null, byName }));
    }
    if (action === 'dispose') {
      return ok(await moveStock(clinicId, String(body.lotId ?? ''), { kind: 'DISPOSED', quantity: -Math.abs(Number(body.quantity) || 0), note: body.note, byName }));
    }
    if (action === 'adjust') {
      // a correction after a count: the ledger keeps the reason
      const delta = Math.trunc(Number(body.delta) || 0);
      if (!delta) return bad('التعديل لازم يكون رقم غير صفر');
      return ok(await moveStock(clinicId, String(body.lotId ?? ''), { kind: 'ADJUSTED', quantity: delta, note: body.note, byName }));
    }
    if (action === 'archive') {
      return ok(await prisma.labSupply.update({ where: { id: params.id }, data: { active: false } }));
    }
    return bad('إجراء غير معروف');
  } catch (e) {
    if (e instanceof Error) return bad(e.message);
    return failed(e, 'lab.supplies.action');
  }
}
