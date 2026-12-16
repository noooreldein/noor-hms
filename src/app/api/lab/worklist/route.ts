/** A section's work, urgent first. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { worklist } from '@/lib/lab/orders';
import { tatState } from '@/lib/lab/results';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const section = req.nextUrl.searchParams.get('section') ?? undefined;
  const rows = await worklist(session.clinicId!, section);
  const now = new Date();

  return ok({
    rows: rows.map(row => ({
      ...row,
      tat: tatState(row.orderedAt, now, row.turnaroundHours).state,
    })),
  });
}
