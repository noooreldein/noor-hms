/**
 * The bills a receptionist works from.
 *
 * GET lists the open ones with their balance; the detail and the money live under [id].
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { openInvoices } from '@/lib/lab/billing';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const q = req.nextUrl.searchParams.get('q')?.trim() ?? '';
  return ok({ invoices: await openInvoices(session.clinicId!, { q }) });
}
