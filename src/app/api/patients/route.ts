import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, clinicOf } from '@/lib/api';
import { checkLimit } from '@/lib/plans';
import { required } from '@/lib/validation';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const q = req.nextUrl.searchParams.get('q')?.trim();
  const patients = await prisma.patient.findMany({
    where: {
      clinicId: session.clinicId!,
      ...(q ? { OR: [{ name: { contains: q } }, { phone: { contains: q } }] } : {}),
    },
    orderBy: { createdAt: 'desc' },
  });
  return ok(patients);
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.name)) return bad('اسم المريض مطلوب');

  const clinic = await clinicOf(cid);
  const count = await prisma.patient.count({ where: { clinicId: cid } });
  const limit = checkLimit(clinic!.plan, 'patients', count);
  if (!limit.ok) return bad(limit.message!, 402);

  const patient = await prisma.patient.create({
    data: {
      clinicId: cid,
      name: body.name, phone: body.phone ?? '',
      email: body.email || null, gender: body.gender || null,
      birthDate: body.birthDate ? new Date(body.birthDate) : null,
      address: body.address || null, notes: body.notes || null,
    },
  });
  return ok(patient);
}
