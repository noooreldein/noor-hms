/**
 * The lab's sections.
 *
 * Reading is open to anyone on the bench; adding one is the lab manager's or the
 * pathologist's call, because a section with no tests in it is a filter nobody can use.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const sections = await prisma.labSection.findMany({
    where: { clinicId: session.clinicId!, active: true },
    orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
    select: { id: true, code: true, nameAr: true, sortOrder: true },
  });
  return ok({ sections });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('إضافة قسم لمدير المعمل أو الطبيب', 403);

  const body = await req.json().catch(() => ({}));
  const nameAr = String(body?.nameAr ?? '').trim();
  const code = String(body?.code ?? '').trim().toUpperCase().replace(/\s+/g, '_');
  if (!nameAr || !code) return bad('مطلوب اسم القسم والكود');

  const exists = await prisma.labSection.findUnique({
    where: { clinicId_code: { clinicId: session.clinicId!, code } },
    select: { id: true },
  });
  if (exists) return bad('يوجد قسم بهذا الكود بالفعل', 409);

  const last = await prisma.labSection.findFirst({
    where: { clinicId: session.clinicId! },
    orderBy: { sortOrder: 'desc' },
    select: { sortOrder: true },
  });
  const section = await prisma.labSection.create({
    data: { clinicId: session.clinicId!, code, nameAr, sortOrder: (last?.sortOrder ?? 0) + 10 },
    select: { id: true, code: true, nameAr: true, sortOrder: true },
  });
  return ok({ section });
}
