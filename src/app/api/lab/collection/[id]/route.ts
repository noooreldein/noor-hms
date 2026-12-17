/**
 * Move a visit: assign it, mark it collected, mark it back at the lab, miss it, or reopen it.
 *
 * One route for the four moves because they are one lifecycle; the rules live in the domain module.
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { assignVisit, collectVisit, receiveVisit, missVisit, reopenVisit } from '@/lib/lab/collection';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action ?? '');

  try {
    let visit;
    switch (action) {
      case 'assign':
        visit = await assignVisit(session.clinicId!, params.id, {
          collectorName: String(body?.collectorName ?? ''),
          routeOrder: body?.routeOrder == null ? null : Number(body.routeOrder),
        });
        break;
      case 'collect':
        visit = await collectVisit(session.clinicId!, params.id);
        break;
      case 'receive':
        visit = await receiveVisit(session.clinicId!, params.id);
        break;
      case 'miss':
        visit = await missVisit(session.clinicId!, params.id, String(body?.reason ?? ''));
        break;
      case 'reopen':
        visit = await reopenVisit(session.clinicId!, params.id);
        break;
      default:
        return bad('حركة غير معروفة');
    }
    await recordAudit({
      clinicId: session.clinicId!,
      actor: userActor(session),
      action: 'UPDATE',
      entity: 'LabOrder',
      entityId: visit.orderId,
      after: { visit: action, status: visit.status },
      ...requestMeta(req),
    });
    return ok({ visit });
  } catch (e: any) {
    return bad(e?.message ?? 'مش قادر أسجل الحركة');
  }
}
