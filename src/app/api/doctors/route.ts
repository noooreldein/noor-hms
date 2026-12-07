import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, minorFromBody, ok, clinicOf } from '@/lib/api';
import { required } from '@/lib/validation';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const doctors = await prisma.doctor.findMany({
    where: { clinicId: session.clinicId! }, orderBy: { createdAt: 'desc' },
  });
  return ok(doctors);
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.name) || !required(body.specialty)) return bad('الاسم والتخصص مطلوبان');

  const clinic = await clinicOf(cid);
  const fee = minorFromBody(body, 'feeMinor', 'fee');
  if (!fee.ok) return bad(fee.error);

  const doctor = await prisma.doctor.create({
    data: {
      clinicId: cid, name: body.name, specialty: body.specialty,
      phone: body.phone || null, feeMinor: fee.minor,
      ...(body.slotMinutes != null && { slotMinutes: Math.min(480, Math.max(5, Number(body.slotMinutes) || 20)) }),
    },
  });
  return ok(doctor);
}
