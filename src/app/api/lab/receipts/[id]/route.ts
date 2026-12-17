/** One receipt, with the lab's own letterhead data and no clinical content at all. */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { receiptFor } from '@/lib/lab/billing';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const [receipt, clinic] = await Promise.all([
    receiptFor(session.clinicId!, params.id),
    prisma.clinic.findUnique({
      where: { id: session.clinicId! },
      select: { name: true, address: true, phone: true, taxRegistrationNumber: true, numeralStyle: true, timezone: true },
    }),
  ]);
  if (!receipt) return bad('الإيصال غير موجود', 404);
  return ok({ receipt, lab: clinic });
}
