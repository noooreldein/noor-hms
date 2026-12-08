import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { isValidDateKey } from '@/lib/time';

/** Days (or part-days) the doctor is not available. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const doctor = await prisma.doctor.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!doctor) return bad('الطبيب غير موجود', 404);
  const timeOff = await prisma.doctorTimeOff.findMany({
    where: { doctorId: doctor.id, date: { gte: new Date(new Date().toISOString().slice(0, 10)) } },
    orderBy: [{ date: 'asc' }],
  });
  return ok(timeOff);
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const doctor = await prisma.doctor.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!doctor) return bad('الطبيب غير موجود', 404);
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يعدل الإجازات', 403);

  const body = await req.json().catch(() => null);
  const date = String(body?.date ?? '');
  if (!isValidDateKey(date)) return bad('تاريخ غير صالح');

  const wholeDay = body?.startMinute == null || body?.endMinute == null;
  if (!wholeDay) {
    const startMinute = Number(body.startMinute);
    const endMinute = Number(body.endMinute);
    if (!Number.isInteger(startMinute) || !Number.isInteger(endMinute) || endMinute <= startMinute) {
      return bad('وقت غير صالح');
    }
    const row = await prisma.doctorTimeOff.create({
      data: {
        clinicId: session.clinicId!, doctorId: doctor.id,
        date: new Date(`${date}T00:00:00Z`),
        startMinute, endMinute, reason: body.reason || null,
      },
    });
    return ok(row);
  }

  const row = await prisma.doctorTimeOff.create({
    data: {
      clinicId: session.clinicId!, doctorId: doctor.id,
      date: new Date(`${date}T00:00:00Z`),
      startMinute: null, endMinute: null, reason: body?.reason || null,
    },
  });
  return ok(row);
}
