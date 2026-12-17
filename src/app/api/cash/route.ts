import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { cashBoard, dayRow, lastReceivedMinor } from '@/lib/cash';
import { prisma } from '@/lib/db';

/** The drawer board: every cash point, what it started with, took and should hold. */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const day = req.nextUrl.searchParams.get('day') ?? undefined;
  const board = await cashBoard(session.clinicId!, day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined);
  // the drawer this person is standing at, not somebody else's
  const mine = board.points.find(p => p.userId === session.userId && (p.status === 'open' || p.status === 'awaiting_handover')) ?? null;
  // a drawer somebody else counted and is waiting for its receiver to count
  const awaiting = board.points.filter(p => p.status === 'awaiting_handover' && p.userId !== session.userId);
  // the drawer at this person's own point, and the handover it went through —
  // so the screen reports this person's count, never the clinic's other point
  const myPoint = board.points.find(p => p.userId === session.userId) ?? null;
  // the handover is found by who took part in it, not by which point it sits at:
  // the receiver has no point of their own for it
  const hand = await prisma.cashHandover.findFirst({
    where: {
      OR: [{ giverId: session.userId }, { receiverId: session.userId }],
      day: { clinicId: session.clinicId!, businessDay: dayRow(board.day) },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const myHandover = hand ? {
    amGiver: hand.giverId === session.userId,
    givenMinor: hand.givenMinor,
    receivedMinor: hand.receivedMinor,
    differenceMinor: hand.differenceMinor,
  } : null;
  const myClosed = myPoint && myPoint.status === 'closed' ? myPoint : null;
  // the money that moved between two people, per point — the board's difference
  // is this one, not the giver's own count against the expected figure
  const dayHandovers = await prisma.cashHandover.findMany({
    where: { day: { clinicId: session.clinicId!, businessDay: dayRow(board.day) } },
    select: { day: { select: { pointId: true } }, differenceMinor: true },
  });
  const handoverDiffs: Record<string, number> = {};
  for (const h of dayHandovers) handoverDiffs[h.day.pointId] = h.differenceMinor;
  return ok({ ...board, mine, awaiting, myClosed, myHandover, handoverDiffs, lastReceivedMinor: await lastReceivedMinor(session.clinicId!, session.userId) });
}
