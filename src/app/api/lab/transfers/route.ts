/** Branch to central lab: the day's boxes and what is waiting to go in one. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, failed, ok } from '@/lib/api';
import { prisma } from '@/lib/db';
import { listTransfers, packTransfer, transferWorklist } from '@/lib/lab/transfers';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  const [transfers, worklist, site] = await Promise.all([
    listTransfers(clinicId),
    transferWorklist(clinicId),
    prisma.clinic.findUnique({ where: { id: clinicId }, select: { name: true, numeralStyle: true } }),
  ]);
  return ok({ transfers, worklist, site });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  try {
    const body = await req.json();
    const specimenIds: string[] = Array.isArray(body.specimenIds) ? body.specimenIds : [];
    const toLab = String(body.toLab ?? '').trim();
    if (!toLab) return bad('اكتب المعمل المركزي الذي يتجه إليه الصندوق');
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
    const transfer = await packTransfer(session.clinicId!, {
      specimenIds,
      toLab,
      courier: body.courier ?? null,
      byName: user?.name ?? null,
      notes: body.notes ?? null,
    });
    return ok(transfer);
  } catch (e) {
    if (e instanceof Error) return bad(e.message);
    return failed(e, 'lab.transfers.create');
  }
}
