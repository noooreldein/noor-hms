/** The catalogue as it stands: what the lab offers, at what price, on which tube. */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { catalogue } from '@/lib/lab/catalogue';

export const dynamic = 'force-dynamic';

/** Add a test. A lab installing this has a hundred to three hundred, and they will not be seeded for it. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('إضافة تحليل لمدير المعمل أو الطبيب', 403);

  const body = await req.json().catch(() => ({}));
  const code = String(body?.code ?? '').trim().toUpperCase();
  const nameAr = String(body?.nameAr ?? '').trim();
  if (!code || !nameAr) return bad('مطلوب كود التحليل واسمه');

  const exists = await prisma.labTest.findFirst({
    where: { clinicId: session.clinicId!, code, deletedAt: null },
    select: { id: true },
  });
  if (exists) return bad('يوجد تحليل بهذا الكود بالفعل', 409);

  const test = await prisma.labTest.create({
    data: {
      clinicId: session.clinicId!,
      code,
      nameAr,
      nameEn: body?.nameEn ? String(body.nameEn).trim() : null,
      // the unit the result is reported in, printed from the order line's own copy
      unit: body?.unit ? String(body.unit).trim() : null,
      section: String(body?.section ?? 'CHEMISTRY').trim().toUpperCase(),
      specimenType: String(body?.specimenType ?? 'BLOOD').trim().toUpperCase(),
      container: body?.container ? String(body.container).trim().toUpperCase() : null,
      turnaroundHours: Number.isFinite(Number(body?.turnaroundHours)) ? Math.max(0, Math.round(Number(body.turnaroundHours))) : 24,
      priceMinor: Number.isFinite(Number(body?.priceMinor)) ? Math.max(0, Math.round(Number(body.priceMinor))) : 0,
    },
    select: { id: true, code: true, nameAr: true },
  });
  return ok({ test });
}

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  return ok({ tests: await catalogue(session.clinicId!) });
}
