/** Everything that happened to one test, newest first. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { testHistory } from '@/lib/lab/catalogue';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  return ok({ history: await testHistory(session.clinicId!, params.id) });
}
