import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinic = await prisma.clinic.findUnique({
    where: { id: session.clinicId! },
    include: {
      users: {
        where: { deletedAt: null },
        select: { id: true, name: true, email: true, role: true, createdAt: true },
      },
    },
  });
  if (!clinic) return bad('العيادة غير موجودة', 404);
  return ok({
    clinic: {
      name: clinic.name, specialty: clinic.specialty, phone: clinic.phone,
      taxRegistrationNumber: clinic.taxRegistrationNumber,
      timezone: clinic.timezone, paymentTermDays: clinic.paymentTermDays,
      address: clinic.address, whatsapp: {
        phone: clinic.waPhone, connected: !!clinic.waConnectedAt,
      },
    },
    team: clinic.users,
    me: session,
  });
}

export async function PATCH(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role !== 'OWNER') return bad('فقط المالك يمكنه تعديل بيانات العيادة', 403);
  const body = await req.json().catch(() => ({}));
  const clinic = await prisma.clinic.update({
    where: { id: session.clinicId! },
    data: {
      ...(body.name != null && { name: body.name }),
      ...(body.specialty !== undefined && { specialty: body.specialty || null }),
      ...(body.paymentTermDays !== undefined && {
        paymentTermDays: Math.max(0, Math.min(365, Math.round(Number(body.paymentTermDays) || 0))),
      }),
      ...(body.phone !== undefined && { phone: body.phone || null }),
      ...(body.address !== undefined && { address: body.address || null }),
      ...(body.taxRegistrationNumber !== undefined && {
        taxRegistrationNumber: body.taxRegistrationNumber ? String(body.taxRegistrationNumber).trim().slice(0, 60) : null,
      }),
    },
  });
  return ok(clinic);
}
