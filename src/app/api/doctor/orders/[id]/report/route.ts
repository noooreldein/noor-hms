/**
 * The printed report, for the doctor who ordered it.
 *
 * A referring doctor needs paper, and the paper has to be the lab's own document — not a second
 * rendering that will drift from it. So this route does one thing the lab's route does not: it checks
 * that this order belongs to this doctor and that its report has been released, and then it hands back
 * the same payload the lab's report page consumes. The document component is the same file.
 *
 * Two refusals matter and both answer 404: an order that is not this doctor's does not exist for them,
 * and a report that is not released has nothing to print — «not yet» and «not yours» must look the same
 * from outside, or the difference itself is information.
 */
import { NextRequest } from 'next/server';
import { bad, ok } from '@/lib/api';
import { prisma } from '@/lib/db';
import { requireDoctor } from '@/lib/doctor-auth';
import { reportPayload } from '@/lib/lab/report-payload';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireDoctor();
  if (error) return error;

  const order = await prisma.labOrder.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, orderingDoctorId: session.doctorId, deletedAt: null },
    select: { id: true, status: true },
  });
  if (!order) return bad('الطلب غير موجود', 404);
  if (order.status !== 'RELEASED') return bad('التقرير لم يُفرج عنه بعد', 404);

  const payload = await reportPayload(session.clinicId!, order.id);
  if (!payload) return bad('الطلب غير موجود', 404);
  return ok(payload);
}
