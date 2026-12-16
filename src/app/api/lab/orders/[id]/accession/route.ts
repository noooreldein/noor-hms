/** Accessioning: the sample is in the lab and gets its label. */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { accession } from '@/lib/lab/orders';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;

  try {
    const specimens = await accession(session.clinicId!, params.id, { collectedBy: session.userId ?? null });
    if (specimens.length) {
      await recordAudit({
        clinicId: session.clinicId!,
        actor: userActor(session),
        action: 'CREATE',
        entity: 'Specimen',
        entityId: specimens[0].id,
        after: { orderId: params.id, barcodes: specimens.map(s => s.barcode) },
        ...requestMeta(req),
      });
    }
    return ok({ specimens });
  } catch (e: any) {
    return bad(e?.message ?? 'تعذر تسجيل العينة', 400);
  }
}
