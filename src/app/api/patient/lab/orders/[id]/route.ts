import { NextRequest } from 'next/server';
import { bad, ok } from '@/lib/api';
import { requirePatient } from '@/lib/patient-auth';
import { patientOrder } from '@/lib/lab/patient-portal';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requirePatient();
  if (error) return error;
  const order = await patientOrder(session.userId, params.id);
  // an order that is not this patient's does not exist for them
  if (!order) return bad('الطلب غير موجود', 404);
  return ok(order);
}
