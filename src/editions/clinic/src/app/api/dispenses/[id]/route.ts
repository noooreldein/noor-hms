import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

/** One dispense, with the stock movements it caused. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const d = await prisma.dispense.findFirst({
    where: { id: params.id, clinicId: cid },
    include: {
      patient: { select: { id: true, name: true, phone: true } },
      doctor: { select: { id: true, name: true } },
      prescription: { select: { id: true, diagnosis: true, medications: true } },
      lines: true,
      movements: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
    },
  });
  if (!d) return bad('الصرف غير موجود', 404);

  return ok({
    id: d.id,
    createdAt: d.createdAt,
    totalMinor: d.totalMinor,
    note: d.note,
    voidedAt: d.voidedAt,
    voidReason: d.voidReason,
    patient: d.patient,
    doctor: d.doctor,
    prescription: d.prescription,
    lines: d.lines,
    movements: d.movements.map(m => ({
      id: m.id, medicineId: m.medicineId, delta: m.delta, balanceAfter: m.balanceAfter,
      reason: m.reason, note: m.note, createdAt: m.createdAt,
    })),
  });
}
