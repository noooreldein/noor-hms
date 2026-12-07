import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, minorFromBody, ok } from '@/lib/api';
import { required } from '@/lib/validation';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const q = req.nextUrl.searchParams.get('q')?.trim();
  const medicines = await prisma.medicine.findMany({
    where: {
      clinicId: session.clinicId!,
      ...(q ? { OR: [{ name: { contains: q } }, { category: { contains: q } }] } : {}),
    },
    orderBy: { name: 'asc' },
  });
  return ok(medicines);
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.name)) return bad('اسم الدواء مطلوب');
  const price = minorFromBody(body, 'priceMinor', 'price');
  if (!price.ok) return bad(price.error);
  const medicine = await prisma.medicine.create({
    data: {
      clinicId: session.clinicId!, name: body.name, category: body.category || 'عام',
      priceMinor: price.minor, stock: Number(body.stock) || 0,
      minStock: Number(body.minStock) || 5,
    },
  });
  return ok(medicine);
}
