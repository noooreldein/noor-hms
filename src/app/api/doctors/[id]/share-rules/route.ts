import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

const CATEGORIES = ['CONSULTATION', 'PROCEDURE', 'LAB', 'OTHER'] as const;

/**
 * A doctor's per-category share rules.
 *
 * An unset field falls back to the doctor's own rule, and a category with no row
 * at all does the same, so a simple contract has no rows here and a real one can
 * say «all of the consultation, nothing of the lab».
 */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const doctor = await prisma.doctor.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!doctor) return bad('الطبيب غير موجود', 404);
  const rules = await prisma.doctorShareRule.findMany({ where: { doctorId: doctor.id }, orderBy: { category: 'asc' } });
  return ok({ shareBp: doctor.shareBp, visitFeeMinor: doctor.visitFeeMinor, rules });
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يعدل نسب الأطباء', 403);
  const clinicId = session.clinicId!;
  const doctor = await prisma.doctor.findFirst({ where: { id: params.id, clinicId } });
  if (!doctor) return bad('الطبيب غير موجود', 404);

  const body = await req.json().catch(() => null);
  const rules = Array.isArray(body?.rules) ? body.rules : [];
  const cleaned = rules
    .filter((r: any) => CATEGORIES.includes(r?.category))
    .map((r: any) => ({
      category: String(r.category),
      shareBp: r.shareBp == null || r.shareBp === '' ? null : Math.max(0, Math.min(10_000, Math.trunc(Number(r.shareBp)))),
      visitFeeMinor: r.visitFeeMinor == null || r.visitFeeMinor === '' ? null : Math.max(0, Math.trunc(Number(r.visitFeeMinor))),
    }));

  await prisma.$transaction([
    prisma.doctorShareRule.deleteMany({ where: { doctorId: doctor.id, category: { notIn: cleaned.map((r: any) => r.category) } } }),
    ...cleaned.map((r: any) => prisma.doctorShareRule.upsert({
      where: { doctorId_category: { doctorId: doctor.id, category: r.category } },
      create: { clinicId, doctorId: doctor.id, category: r.category, shareBp: r.shareBp, visitFeeMinor: r.visitFeeMinor },
      update: { shareBp: r.shareBp, visitFeeMinor: r.visitFeeMinor },
    })),
  ]);

  const saved = await prisma.doctorShareRule.findMany({ where: { doctorId: doctor.id }, orderBy: { category: 'asc' } });
  return ok({ rules: saved });
}
