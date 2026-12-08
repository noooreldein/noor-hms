import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

/** A doctor's own working ranges, several per weekday if they split the day. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const doctor = await prisma.doctor.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!doctor) return bad('الطبيب غير موجود', 404);
  const hours = await prisma.workingHours.findMany({
    where: { doctorId: doctor.id },
    orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
  });
  return ok({ doctorId: doctor.id, slotMinutes: doctor.slotMinutes, hours });
}

/** Replace the doctor's whole week in one call. */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const doctor = await prisma.doctor.findFirst({ where: { id: params.id, clinicId: session.clinicId! } });
  if (!doctor) return bad('الطبيب غير موجود', 404);
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يعدل مواعيد العمل', 403);

  const body = await req.json().catch(() => null);
  const ranges: { weekday: number; startMinute: number; endMinute: number }[] = Array.isArray(body?.ranges) ? body.ranges : [];
  for (const r of ranges) {
    if (!Number.isInteger(r.weekday) || r.weekday < 0 || r.weekday > 6) return bad('يوم غير صالح');
    if (!Number.isInteger(r.startMinute) || !Number.isInteger(r.endMinute)) return bad('وقت غير صالح');
    if (r.startMinute < 0 || r.endMinute > 1440 || r.endMinute <= r.startMinute) {
      return bad('وقت النهاية لازم يكون بعد البداية');
    }
  }

  await prisma.$transaction([
    prisma.workingHours.deleteMany({ where: { doctorId: doctor.id } }),
    prisma.workingHours.createMany({
      data: ranges.map(r => ({
        clinicId: session.clinicId!, doctorId: doctor.id,
        weekday: r.weekday, startMinute: r.startMinute, endMinute: r.endMinute,
      })),
    }),
  ]);

  const hours = await prisma.workingHours.findMany({
    where: { doctorId: doctor.id }, orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
  });
  return ok({ doctorId: doctor.id, hours });
}
