import { NextRequest } from 'next/server';
import { bad, ok } from '@/lib/api';
import { requirePatient } from '@/lib/patient-auth';
import { patientLabInvoice } from '@/lib/lab/patient-portal';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requirePatient();
  if (error) return error;
  const invoice = await patientLabInvoice(session.userId, params.id);
  // an invoice that is not this patient's does not exist for them
  if (!invoice) return bad('الفاتورة غير موجودة', 404);
  return ok(invoice);
}
