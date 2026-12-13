import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, minorFromBody, ok, readPage, pageEnvelope } from '@/lib/api';
import { required } from '@/lib/validation';

/** Optional visit types with their own length (and price). */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const page = readPage(req);
  const where = { clinicId: session.clinicId! };
  const [items, total] = await Promise.all([
    prisma.service.findMany({
      where, orderBy: { name: 'asc' }, skip: page.skip, take: page.take,
      select: { id: true, name: true, minutes: true, priceMinor: true, doctorId: true, category: true },
    }),
    prisma.service.count({ where }),
  ]);
  return ok(pageEnvelope(items, total, page));
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يضيف خدمات', 403);
  const body = await req.json().catch(() => null);
  if (!body || !required(body.name)) return bad('اسم الخدمة مطلوب');
  const minutes = Number(body.minutes);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) return bad('مدة غير صالحة (5 إلى 480 دقيقة)');
  const price = minorFromBody(body, 'priceMinor', 'price');
  if (!price.ok) return bad(price.error);

  const CATEGORIES = ['CONSULTATION', 'PROCEDURE', 'LAB', 'OTHER'];
  const category = CATEGORIES.includes(body.category) ? body.category : 'CONSULTATION';

  const service = await prisma.service.create({
    data: {
      clinicId: session.clinicId!,
      doctorId: body.doctorId || null,
      name: body.name,
      minutes,
      priceMinor: price.minor,
      category,
    },
  });
  return ok(service);
}
