import { ok } from '@/lib/api';
import { requirePatient } from '@/lib/patient-auth';
import { patientOrders } from '@/lib/lab/patient-portal';

export const dynamic = 'force-dynamic';

/** The patient's own lab orders. Nothing else in the clinic is reachable from here. */
export async function GET() {
  const { session, error } = await requirePatient();
  if (error) return error;
  return ok({ orders: await patientOrders(session.userId) });
}
