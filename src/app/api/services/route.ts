import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { required } from '@/lib/validation';

/** Optional visit types with their own length (and price). */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const services = await prisma.service.findMany({
    where: { clinicId: session.clinicId! },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, minutes: true, price: true, doctorId: true },
  });
  return ok(services);
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يضيف خدمات', 403);
  const body = await req.json().catch(() => null);
  if (!body || !required(body.name)) return bad('اسم الخدمة مطلوب');
  const minutes = Number(body.minutes);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) return bad('مدة غير صالحة (٥ إلى ٤٨٠ دقيقة)');

  const service = await prisma.service.create({
    data: {
      clinicId: session.clinicId!,
      doctorId: body.doctorId || null,
      name: body.name,
      minutes,
      price: Number(body.price) || 0,
    },
  });
  return ok(service);
}
