import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, pageEnvelope, readPage } from '@/lib/api';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';
import { StockError, dispense } from '@/lib/pharmacy';

/** The pharmacy ledger: every dispense, newest first. */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const url = new URL(req.url);
  const patientId = url.searchParams.get('patientId');
  const p = readPage(req);

  const where = { clinicId: cid, ...(patientId ? { patientId } : {}) };
  const [total, rows] = await Promise.all([
    prisma.dispense.count({ where }),
    prisma.dispense.findMany({
      where,
      include: {
        patient: { select: { name: true } },
        doctor: { select: { name: true } },
        prescription: { select: { id: true, diagnosis: true } },
        lines: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: p.skip,
      take: p.take,
    }),
  ]);

  return ok(pageEnvelope(rows.map(d => ({
    id: d.id,
    createdAt: d.createdAt,
    patient: d.patient.name,
    patientId: d.patientId,
    doctor: d.doctor?.name ?? null,
    prescriptionId: d.prescriptionId,
    diagnosis: d.prescription?.diagnosis ?? null,
    totalMinor: d.totalMinor,
    note: d.note,
    voidedAt: d.voidedAt,
    voidReason: d.voidReason,
    lines: d.lines.map(l => ({
      id: l.id, medicineId: l.medicineId, name: l.name, qty: l.qty,
      unitPriceMinor: l.unitPriceMinor, totalMinor: l.totalMinor,
    })),
  })), total, p));
}

/** Hand medicines to a patient, deducting the shelf. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !body.patientId) return bad('المريض مطلوب');
  if (!Array.isArray(body.lines) || !body.lines.length) return bad('أضف دواءً واحداً على الأقل');

  try {
    const result = await dispense({
      clinicId: cid,
      patientId: String(body.patientId),
      doctorId: body.doctorId || null,
      prescriptionId: body.prescriptionId || null,
      note: body.note || null,
      userId: session.userId,
      lines: body.lines.map((l: any) => ({ medicineId: String(l.medicineId ?? ''), qty: Number(l.qty) })),
    });

    const created = await prisma.dispense.findUnique({
      where: { id: result.id },
      include: { lines: true },
    });
    await recordAudit({
      clinicId: cid,
      actor: userActor(session),
      action: 'CREATE',
      entity: 'Dispense',
      entityId: result.id,
      patientId: String(body.patientId),
      after: created ? { ...created, lines: created.lines } : { totalMinor: result.totalMinor },
      ...requestMeta(req),
    });
    return ok(result);
  } catch (e) {
    if (e instanceof StockError) {
      return bad(e.message, e.code === 'NOT_FOUND' ? 404 : 400);
    }
    throw e;
  }
}
