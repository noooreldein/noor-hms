/**
 * The critical list, for everyone whose job it could be to act on it.
 *
 * The ordering doctor sees it, the lab manager sees it, and so does the front
 * desk — because in a real lab the desk is who picks up the phone, and a critical
 * result that only exists on a doctor's screen is a result nobody acted on.
 *
 * Reading is open to every staff member in the clinic. Acknowledging is a named
 * act: by phone it needs a note saying who was called.
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { acknowledgeAlert, openAlerts } from '@/lib/lab/alerts';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const alerts = await openAlerts(session.clinicId!);
  return ok({ alerts, overdue: alerts.filter(a => a.overdue).length });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const alertId = String(body?.alertId ?? '');
  const channel = String(body?.channel ?? 'PLATFORM').toUpperCase() === 'PHONE' ? 'PHONE' : 'PLATFORM';
  const note = body?.note == null ? null : String(body.note);
  if (!alertId) return bad('مطلوب تحديد التنبيه');

  const result = await acknowledgeAlert(session.clinicId!, alertId, session.userId!, channel, note);
  if (!result.ok) {
    const message =
      result.reason === 'NOT_FOUND' ? 'التنبيه غير موجود'
        : result.reason === 'ALREADY' ? 'التنبيه اتأكد قبل كده'
          : 'لو التأكيد بالتليفون، اكتب اسم الدكتور اللي اتصلت بيه والوقت';
    return bad(message, result.reason === 'NOT_FOUND' ? 404 : 400);
  }

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'LabAlert',
    entityId: alertId,
    after: { acknowledgedChannel: channel, acknowledgedNote: note },
    ...requestMeta(req),
  });

  return ok({ acknowledgedAt: result.acknowledgedAt });
}
