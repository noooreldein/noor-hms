/**
 * Attach the printed report to a notice.
 *
 * The renderer is the same Chrome pipeline the lab prints with (scripts/notice-render.mjs),
 * and it hands back a path on this server. The bytes are hashed here, once, so approval can
 * later be bound to them.
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { attachReport } from '@/lib/lab/notices';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const filePath = String(body?.filePath ?? '').trim();
  if (!filePath) return bad('مطلوب مسار الملف');

  const notice = await prisma.labNotice.findFirst({
    where: { id: params.id, clinicId: session.clinicId! },
    select: { orderId: true },
  });
  if (!notice?.orderId) return bad('الرسالة مش مربوطة بطلب — مفيش تقرير يتولّد لها', 400);

  try {
    // the report must belong to the patient the notice is addressed to, checked here rather
    // than left for a person to notice
    const outcome = await attachReport(session.clinicId!, params.id, filePath, notice.orderId);
    if (!outcome.ok) {
      const message =
        outcome.reason === 'NOT_FOUND' ? 'الرسالة غير موجودة'
          : outcome.reason === 'PATIENT_MISMATCH' ? 'تقرير الطلب ده لمريض تاني — مش هينفع يترفق بالرسالة'
            : outcome.reason === 'WRONG_FILE' ? 'الملف مش بتاع الرسالة دي — كل رسالة ليها ملفها'
            : outcome.reason === 'ORDER_NOT_FOUND' ? 'الطلب غير موجود'
              : 'الرسالة اتعدت مرحلة الإعداد — مينفعش نضيف ملف';
      return bad(message, outcome.reason === 'NOT_FOUND' || outcome.reason === 'ORDER_NOT_FOUND' ? 404 : 400);
    }
    return ok({ fileHash: outcome.notice.fileHash, fileBytes: outcome.notice.fileBytes });
  } catch (error: any) {
    return bad(error?.message ?? 'مش قادر أقرا الملف', 400);
  }
}
