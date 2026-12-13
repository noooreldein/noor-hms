import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { CashError, lastReceivedMinor, receiveHandover } from '@/lib/cash';

/**
 * The receiver counts the cash handed over and closes the giver's shift.
 *
 * Only the receiver can do this, and never the person who handed it over: the
 * point of a handover is that two people each counted, so one person confirming
 * both sides is refused here rather than left to be avoided by habit.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const body = await req.json().catch(() => null);
  const me = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  try {
    const result = await receiveHandover({
      clinicId: session.clinicId!,
      receiverId: session.userId,
      receiverName: me?.name ?? '',
      receivedMinor: Number(body?.receivedMinor),
      note: body?.note ?? null,
    });
    return ok(result);
  } catch (e) {
    if (e instanceof CashError) return bad(e.message, 409);
    throw e;
  }
}

/** What this person last received, so their next drawer can open on it. */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const lastReceived = await lastReceivedMinor(session.clinicId!, session.userId);
  return ok({ lastReceivedMinor: lastReceived });
}
