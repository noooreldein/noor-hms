/** One box: dispatch it, answer for a barcode, or close it. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, failed, ok } from '@/lib/api';
import { closeTransfer, dispatchTransfer, getTransfer, receiveItem } from '@/lib/lab/transfers';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const transfer = await getTransfer(session.clinicId!, params.id);
  if (!transfer) return bad('المناوبة غير موجودة', 404);
  return ok(transfer);
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  try {
    const body = await req.json();
    const action = String(body.action ?? '');
    if (action === 'dispatch') return ok(await dispatchTransfer(clinicId, params.id));
    if (action === 'receive') {
      return ok(
        await receiveItem(clinicId, params.id, {
          barcode: String(body.barcode ?? ''),
          status: body.status,
          reason: body.reason ?? null,
        }),
      );
    }
    if (action === 'close') return ok(await closeTransfer(clinicId, params.id));
    return bad('إجراء غير معروف');
  } catch (e) {
    if (e instanceof Error) return bad(e.message);
    return failed(e, 'lab.transfers.action');
  }
}
