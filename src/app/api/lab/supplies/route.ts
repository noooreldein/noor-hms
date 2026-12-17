/** The shelf: what the bench consumes, and what is left in each lot. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, failed, ok } from '@/lib/api';
import { prisma } from '@/lib/db';
import { createSupply, listSupplies } from '@/lib/lab/supplies';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  const [supplies, site] = await Promise.all([
    listSupplies(clinicId),
    prisma.clinic.findUnique({ where: { id: clinicId }, select: { name: true, numeralStyle: true } }),
  ]);
  return ok({ supplies, site });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  try {
    const body = await req.json();
    return ok(await createSupply(session.clinicId!, body));
  } catch (e) {
    if (e instanceof Error) return bad(e.message);
    return failed(e, 'lab.supplies.create');
  }
}
