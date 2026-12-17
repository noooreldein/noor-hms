/** The shift close-out: what came in by method, and what is still owed. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { shiftTotals } from '@/lib/lab/billing';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const from = req.nextUrl.searchParams.get('from');
  const to = req.nextUrl.searchParams.get('to');
  const start = from ? new Date(from) : new Date(new Date().setHours(0, 0, 0, 0));
  const end = to ? new Date(to) : new Date(start.getTime() + 24 * 3600 * 1000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return bad('التاريخ غير صحيح');
  return ok({ shift: await shiftTotals(session.clinicId!, start, end) });
}
