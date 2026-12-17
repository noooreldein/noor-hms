/**
 * Everything a printed report needs, in one answer.
 *
 * The letterhead comes from the clinic row, not from a constant: the lab's own name,
 * address and phone are what a patient carries away from the counter.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: { orderId: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;

  const order = await prisma.labOrder.findFirst({
    where: { id: params.orderId, clinicId: session.clinicId!, deletedAt: null },
    include: {
      patient: { select: { id: true, name: true, gender: true, birthDate: true, phone: true, nationalId: true, fileNo: true } },
      specimens: { select: { barcode: true, specimenType: true, container: true, status: true, collectedAt: true, receivedAt: true } },
      lines: {
        include: {
          test: { select: { nameAr: true, nameEn: true, unit: true, section: true, specimenType: true } },
          result: true,
        },
      },
    },
  });
  if (!order) return bad('الطلب غير موجود', 404);

  // LabOrder carries the ids, not the relations: the letterhead and the referring
  // doctor are read in their own right rather than joined through the order.
  const [lab, doctor] = await Promise.all([
    prisma.clinic.findUnique({
      where: { id: session.clinicId! },
      select: { name: true, address: true, phone: true, numeralStyle: true, timezone: true },
    }),
    order.orderingDoctorId
      ? prisma.doctor.findUnique({ where: { id: order.orderingDoctorId }, select: { name: true } })
      : Promise.resolve(null),
  ]);

  const ids = [...new Set(order.lines.flatMap(l => [l.result?.enteredById, l.result?.authorisedById]).filter(Boolean))] as string[];
  const users = ids.length
    ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  const name = new Map(users.map(u => [u.id, u.name]));

  return ok({
    lab: lab ?? { name: '', address: null, phone: null },
    order: {
      id: order.id,
      priority: order.priority,
      status: order.status,
      orderedAt: order.orderedAt,
      releasedAt: order.releasedAt,
      totalMinor: order.totalMinor,
      reportNo: order.reportNo,
      doctorName: doctor?.name ?? null,
    },
    patient: order.patient,
    lines: order.lines.map(line => ({
      // the line's copy wins: it is what the test was called when this order was placed
      testName: line.nameArSnapshot ?? line.test.nameAr,
      testNameEn: line.nameEnSnapshot ?? line.test.nameEn,
      section: line.test.section,
      status: line.status,
      value: line.result?.valueNumeric != null ? String(line.result.valueNumeric) : line.result?.valueText ?? null,
      // the unit the instrument reported with wins; failing that, the unit the test was
      // ordered under. An empty unit on a printed result is not a smaller problem than a
      // wrong one, so the chain ends at the test's own canonical unit.
      unit: line.result?.unit ?? line.unitSnapshot ?? line.test.unit ?? null,
      rangeLow: line.result?.rangeLow ?? null,
      rangeHigh: line.result?.rangeHigh ?? null,
      comment: line.result?.comment ?? null,
      enteredByName: line.result?.enteredById ? name.get(line.result.enteredById) ?? null : null,
      source: line.result?.source ?? 'MANUAL',
      instrumentName: line.result?.instrumentName ?? null,
      enteredAt: line.result?.enteredAt ?? null,
      authorisedByName: line.result?.authorisedById ? name.get(line.result.authorisedById) ?? null : null,
      authorisedAt: line.result?.authorisedAt ?? null,
      authorisationPolicy: line.result?.authorisationPolicy ?? null,
    })),
    specimens: order.specimens.map(sp => ({
      barcode: sp.barcode, type: sp.specimenType, container: sp.container, status: sp.status,
      collectedAt: sp.collectedAt, receivedAt: sp.receivedAt,
    })),
    // the patient's own identifier: a name is not unique and a lab knows it
    // the lab's own file number; never a fragment of a database id
    patientFileNo: order.patient.fileNo == null ? '—' : String(order.patient.fileNo),
  });
}
