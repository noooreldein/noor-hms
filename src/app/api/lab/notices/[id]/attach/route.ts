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
import { attachFile } from '@/lib/lab/notices';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const filePath = String(body?.filePath ?? '').trim();
  if (!filePath) return bad('مطلوب مسار الملف');

  try {
    const outcome = await attachFile(session.clinicId!, params.id, filePath);
    if (!outcome.ok) {
      return bad(
        outcome.reason === 'NOT_FOUND' ? 'الرسالة غير موجودة' : 'الرسالة اتعدت مرحلة الإعداد — مينفعش نضيف ملف',
        outcome.reason === 'NOT_FOUND' ? 404 : 400,
      );
    }
    return ok({ fileHash: outcome.notice.fileHash, fileBytes: outcome.notice.fileBytes });
  } catch (error: any) {
    return bad(error?.message ?? 'مش قادر أقرا الملف', 400);
  }
}
