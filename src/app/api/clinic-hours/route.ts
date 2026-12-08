import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { DEFAULT_TIMEZONE, isValidTimezone } from '@/lib/time';

/** Clinic-wide default hours (used by any doctor without hours of their own). */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const [clinic, hours] = await Promise.all([
    prisma.clinic.findUnique({ where: { id: session.clinicId! }, select: { timezone: true } }),
    prisma.clinicHours.findMany({
      where: { clinicId: session.clinicId! },
      orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
    }),
  ]);
  return ok({ timezone: clinic?.timezone || DEFAULT_TIMEZONE, hours });
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role !== 'OWNER') return bad('فقط المالك يعدل مواعيد العيادة', 403);

  const body = await req.json().catch(() => null);
  const ranges: { weekday: number; startMinute: number; endMinute: number }[] = Array.isArray(body?.ranges) ? body.ranges : [];
  for (const r of ranges) {
    if (!Number.isInteger(r.weekday) || r.weekday < 0 || r.weekday > 6) return bad('يوم غير صالح');
    if (!Number.isInteger(r.startMinute) || !Number.isInteger(r.endMinute)) return bad('وقت غير صالح');
    if (r.startMinute < 0 || r.endMinute > 1440 || r.endMinute <= r.startMinute) {
      return bad('وقت النهاية لازم يكون بعد البداية');
    }
  }
  const timezone = body?.timezone;
  if (timezone != null && !isValidTimezone(String(timezone))) return bad('منطقة زمنية غير صالحة');

  await prisma.$transaction([
    prisma.clinicHours.deleteMany({ where: { clinicId: session.clinicId! } }),
    prisma.clinicHours.createMany({
      data: ranges.map(r => ({
        clinicId: session.clinicId!, weekday: r.weekday,
        startMinute: r.startMinute, endMinute: r.endMinute,
      })),
    }),
    ...(timezone != null
      ? [prisma.clinic.update({ where: { id: session.clinicId! }, data: { timezone: String(timezone) } })]
      : []),
  ]);

  const hours = await prisma.clinicHours.findMany({
    where: { clinicId: session.clinicId! },
    orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
  });
  return ok({ timezone: timezone ?? undefined, hours });
}
