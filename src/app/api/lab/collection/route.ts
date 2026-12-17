/** The day's home visits: who goes, when, where, and what the collector carries. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { prisma } from '@/lib/db';
import { dayVisits } from '@/lib/lab/collection';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const dayParam = req.nextUrl.searchParams.get('day');
  const day = dayParam ? new Date(`${dayParam}T00:00:00`) : new Date();
  if (Number.isNaN(day.getTime())) return ok({ visits: [] });
  const lab = await prisma.clinic.findUnique({
    where: { id: session.clinicId! },
    select: { numeralStyle: true, name: true },
  });
  return ok({
    day: day.toISOString().slice(0, 10),
    numeralStyle: lab?.numeralStyle ?? 'LATIN',
    site: lab?.name ?? null,
    visits: await dayVisits(session.clinicId!, day),
  });
}
