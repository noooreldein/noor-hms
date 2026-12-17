import { ok } from '@/lib/api';
import { requirePatient } from '@/lib/patient-auth';
import { patientLabInvoices } from '@/lib/lab/patient-portal';

export const dynamic = 'force-dynamic';

/** The patient's own lab bills. Nothing else in the lab is reachable from here. */
export async function GET() {
  const { session, error } = await requirePatient();
  if (error) return error;
  return ok({ invoices: await patientLabInvoices(session.userId) });
}
