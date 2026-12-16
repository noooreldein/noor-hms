/** The catalogue as it stands: what the lab offers, at what price, on which tube. */
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { catalogue } from '@/lib/lab/catalogue';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  return ok({ tests: await catalogue(session.clinicId!) });
}
