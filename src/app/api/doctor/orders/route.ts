import { NextRequest } from 'next/server';
import { bad, failed, ok } from '@/lib/api';
import { prisma } from '@/lib/db';
import { requireDoctor } from '@/lib/doctor-auth';
import { doctorOrders, doctorPatients, doctorPlaceOrder } from '@/lib/lab/doctor-portal';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { session, error } = await requireDoctor();
  if (error) return error;
  const clinicId = session.clinicId!;
  const [orders, patients, clinic, catalogue] = await Promise.all([
    doctorOrders(clinicId, session.doctorId),
    doctorPatients(clinicId, session.doctorId),
    prisma.clinic.findUnique({ where: { id: clinicId }, select: { name: true, numeralStyle: true } }),
    // what the doctor can ask for: names and tubes, never a price the lab has not quoted
    prisma.labTest.findMany({
      where: { clinicId, deletedAt: null },
      orderBy: { nameAr: 'asc' },
      select: { id: true, nameAr: true, container: true },
    }),
  ]);
  const doctor = await prisma.doctor.findUnique({ where: { id: session.doctorId }, select: { name: true, specialty: true } });
  return ok({ orders, patients, site: clinic, doctor, catalogue });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireDoctor();
  if (error) return error;
  try {
    const body = await req.json();
    const patientId = String(body.patientId ?? '');
    const testIds: string[] = Array.isArray(body.testIds) ? body.testIds : [];
    if (!patientId) return bad('اختار المريض');
    if (!testIds.length) return bad('اختار تحليل واحد على الأقل');
    return ok(await doctorPlaceOrder(session.clinicId!, session.doctorId, { patientId, testIds }));
  } catch (e) {
    if (e instanceof Error) return bad(e.message);
    return failed(e, 'doctor.orders.create');
  }
}
