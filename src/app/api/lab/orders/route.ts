/**
 * Lab orders: create one, and read the ones that exist.
 *
 * Creating an order prices it here, not when it is read — see src/lib/lab/orders.ts.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { createOrder } from '@/lib/lab/orders';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const status = req.nextUrl.searchParams.get('status');
  const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') ?? 1) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get('pageSize') ?? 25) || 25));

  const where = {
    clinicId: session.clinicId!,
    deletedAt: null,
    ...(status ? { status } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.labOrder.findMany({
      where,
      orderBy: [{ orderedAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        patient: { select: { id: true, name: true, phone: true } },
        lines: { select: { id: true, status: true, priceMinor: true, test: { select: { nameAr: true } } } },
      },
    }),
    prisma.labOrder.count({ where }),
  ]);

  return ok({ items, total, page, pageSize, hasMore: page * pageSize < total });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  try {
    const order = await createOrder(session.clinicId!, {
      patientId: String(body?.patientId ?? ''),
      testIds: Array.isArray(body?.testIds) ? body.testIds.map(String) : [],
      packageId: body?.packageId ? String(body.packageId) : null,
      priority: body?.priority === 'STAT' || body?.priority === 'URGENT' ? body.priority : 'ROUTINE',
      orderingDoctorId: body?.orderingDoctorId ? String(body.orderingDoctorId) : null,
      homeCollection: Boolean(body?.homeCollection),
      homeAddress: body?.homeAddress ? String(body.homeAddress) : null,
      homeSlotAt: body?.homeSlotAt ? new Date(body.homeSlotAt) : null,
      homeSlotEndAt: body?.homeSlotEndAt ? new Date(body.homeSlotEndAt) : null,
      notes: body?.notes ? String(body.notes) : null,
    });

    await recordAudit({
      clinicId: session.clinicId!,
      actor: userActor(session),
      action: 'CREATE',
      entity: 'LabOrder',
      entityId: order.id,
      after: { totalMinor: order.totalMinor, lines: order.lines.length },
      ...requestMeta(req),
    });
    return ok(order);
  } catch (e: any) {
    return bad(e?.message ?? 'تعذر إنشاء الطلب');
  }
}
