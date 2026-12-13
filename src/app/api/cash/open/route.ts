import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { CashError, openDrawer } from '@/lib/cash';

/** Open the drawer of the person at the desk, with the float they start from. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const body = await req.json().catch(() => null);
  const me = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  try {
    const result = await openDrawer({
      clinicId: session.clinicId!,
      userId: session.userId,
      name: me?.name ?? 'الكاشير',
      openingFloatMinor: body?.openingFloatMinor == null || body?.openingFloatMinor === ''
        ? null
        : Number(body.openingFloatMinor),
    });
    return ok(result);
  } catch (e) {
    if (e instanceof CashError) return bad(e.message, 409);
    throw e;
  }
}
