import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { ShareError, doctorShareSummary } from '@/lib/doctor-share';

/** What the doctor is owed for a period, and the payouts already raised. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const fromRaw = req.nextUrl.searchParams.get('from');
  const toRaw = req.nextUrl.searchParams.get('to');
  const now = new Date();
  const from = fromRaw ? new Date(fromRaw) : new Date(now.getFullYear(), now.getMonth(), 1);
  const to = toRaw ? new Date(toRaw) : new Date(now.getFullYear(), now.getMonth() + 1, 1);

  try {
    const summary = await doctorShareSummary({ clinicId: cid, doctorId: params.id, from, to });
    const payouts = await prisma.doctorPayout.findMany({
      where: { clinicId: cid, doctorId: params.id },
      orderBy: [{ periodStart: 'desc' }, { id: 'desc' }],
      take: 12,
    });
    return ok({ summary, payouts });
  } catch (e) {
    if (e instanceof ShareError) return bad(e.message, e.code === 'NOT_FOUND' ? 404 : 400);
    throw e;
  }
}
