/**
 * The patient's assistant, inside the platform.
 *
 * It answers from the signed-in patient's own rows and from nothing else: the scope comes from the session,
 * never from the request. A question that is clinical gets the same fixed sentence every time, whatever
 * model is or is not configured, because the system does not form an opinion about a value.
 */
import { NextRequest } from 'next/server';
import { bad, ok } from '@/lib/api';
import { requirePatient } from '@/lib/patient-auth';
import { assistantReply } from '@/lib/lab/assistant';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const { session, error } = await requirePatient();
  if (error) return error;

  const body = await req.json().catch(() => null);
  const question = String(body?.question ?? '').trim();
  if (!question) return bad('اكتب سؤالك');
  if (question.length > 500) return bad('السؤال طويل — اختصره');

  const reply = await assistantReply({ patientUserId: session.userId!, question });
  return ok(reply);
}
