import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { cashBoard } from '@/lib/cash';

/** The drawer board: every cash point, what it started with, took and should hold. */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const day = req.nextUrl.searchParams.get('day') ?? undefined;
  const board = await cashBoard(session.clinicId!, day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined);
  // the drawer this person is standing at, not somebody else's
  const mine = board.points.find(p => p.userId === session.userId && p.status === 'open') ?? null;
  return ok({ ...board, mine });
}
