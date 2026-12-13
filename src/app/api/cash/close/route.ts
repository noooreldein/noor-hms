import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { CashError, closeDrawer } from '@/lib/cash';

/**
 * Close the drawer with the count. The expected figure is summed from the cash
 * payments taken, so the difference is a fact about the day rather than a
 * comparison against a number somebody typed at the start.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const body = await req.json().catch(() => null);
  const me = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  try {
    const result = await closeDrawer({
      clinicId: session.clinicId!,
      userId: session.userId,
      name: me?.name ?? 'الكاشير',
      countedMinor: Number(body?.countedMinor),
      handoverMinor: body?.handoverMinor == null ? null : Number(body.handoverMinor),
      note: body?.note ?? null,
    });
    return ok(result);
  } catch (e) {
    if (e instanceof CashError) return bad(e.message, 409);
    throw e;
  }
}
