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
      patient: { select: { id: true, name: true, gender: true, birthDate: true, phone: true } },
      specimens: { select: { barcode: true, specimenType: true, container: true, status: true } },
      lines: {
        include: {
          test: { select: { nameAr: true, nameEn: true, section: true, specimenType: true } },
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

  // What was done about a critical value, from the record that exists because release
  // is blocked until somebody acknowledges. A report must print the call that was made,
  // or say plainly that none was.
  const alerts = await prisma.labAlert.findMany({
    where: { clinicId: session.clinicId!, orderId: params.orderId },
    select: {
      resultId: true, flag: true, valueText: true, createdAt: true,
      acknowledgedAt: true, acknowledgedById: true, acknowledgedChannel: true, acknowledgedNote: true,
    },
  });
  const ackIds = [...new Set(alerts.map(a => a.acknowledgedById).filter(Boolean))] as string[];
  const ackUsers = ackIds.length
    ? await prisma.user.findMany({ where: { id: { in: ackIds } }, select: { id: true, name: true } })
    : [];
  const ackName = new Map(ackUsers.map(u => [u.id, u.name]));
  const alertByResult = new Map(alerts.map(a => [a.resultId, {
    flag: a.flag,
    valueText: a.valueText,
    raisedAt: a.createdAt,
    acknowledgedAt: a.acknowledgedAt,
    acknowledgedChannel: a.acknowledgedChannel,
    acknowledgedNote: a.acknowledgedNote,
    acknowledgedByName: a.acknowledgedById ? ackName.get(a.acknowledgedById) ?? null : null,
  }]));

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
      testName: line.test.nameAr,
      testNameEn: line.test.nameEn,
      section: line.test.section,
      status: line.status,
      value: line.result?.valueNumeric != null ? String(line.result.valueNumeric) : line.result?.valueText ?? null,
      unit: line.result?.unit ?? null,
      flag: line.result?.flag ?? null,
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
      alert: line.result ? alertByResult.get(line.result.id) ?? null : null,
    })),
    specimens: order.specimens.map(sp => ({ barcode: sp.barcode, type: sp.specimenType, container: sp.container, status: sp.status })),
  });
}
