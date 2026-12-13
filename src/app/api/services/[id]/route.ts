import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يحذف خدمات', 403);
  const service = await prisma.service.findFirst({
    where: { id: params.id, clinicId: session.clinicId! },
  });
  if (!service) return bad('الخدمة غير موجودة', 404);
  await prisma.service.delete({ where: { id: service.id } });
  return ok({ done: true });
}

/** Change what a service is: its category decides which share rule prices it. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يعدل خدمات', 403);
  const service = await prisma.service.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!service) return bad('الخدمة غير موجودة', 404);
  const body = await req.json().catch(() => null);
  const CATEGORIES = ['CONSULTATION', 'PROCEDURE', 'LAB', 'OTHER'];
  const data: any = {};
  if (CATEGORIES.includes(body?.category)) data.category = body.category;
  if (body?.name != null && String(body.name).trim()) data.name = String(body.name).trim();
  if (!Object.keys(data).length) return bad('مفيش حاجة تتعدل');
  const updated = await prisma.service.update({ where: { id: service.id }, data });
  return ok(updated);
}
