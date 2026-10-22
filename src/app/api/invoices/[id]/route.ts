import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.invoice.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!existing) return bad('الفاتورة غير موجودة', 404);
  const body = await req.json().catch(() => ({}));
  const invoice = await prisma.invoice.update({
    where: { id: params.id },
    data: { ...(body.status != null && { status: body.status }) },
  });
  return ok(invoice);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const existing = await prisma.invoice.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!existing) return bad('الفاتورة غير موجودة', 404);
  await prisma.invoice.delete({ where: { id: params.id } });
  return ok({ done: true });
}
