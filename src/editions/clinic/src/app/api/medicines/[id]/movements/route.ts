import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, pageEnvelope, readPage } from '@/lib/api';

/** The shelf statement for one medicine: every change, newest first. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const medicine = await prisma.medicine.findFirst({
    where: { id: params.id, clinicId: cid },
    select: { id: true, name: true, stock: true, minStock: true, priceMinor: true, expiryDate: true },
  });
  if (!medicine) return bad('الدواء غير موجود', 404);

  const p = readPage(req);
  const where = { clinicId: cid, medicineId: params.id };
  const [total, rows] = await Promise.all([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({
      where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: p.skip, take: p.take,
    }),
  ]);

  return ok({
    medicine,
    ...pageEnvelope(rows.map(m => ({
      id: m.id, delta: m.delta, balanceAfter: m.balanceAfter, reason: m.reason,
      note: m.note, dispenseId: m.dispenseId, prescriptionId: m.prescriptionId, createdAt: m.createdAt,
    })), total, p),
  });
}
