/**
 * Home collection: the visit, its route, and what happened at the door.
 *
 * A home visit is not an order with a flag on it. It has a life of its own — someone is assigned,
 * it happens or it is missed, the sample comes back to the lab — and a collector's day is a list
 * of them in an order. This module holds those transitions so the screens stay thin and the rules
 * live in one place.
 *
 * Nothing here knows what a test is for. The route sheet names the tubes a visit needs, because a
 * collector carries tubes, not results: what the tests will say does not exist yet when the visit
 * happens, and it never belongs on a sheet that travels outside the lab.
 */
import { randomBytes } from 'crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db';

export const VISIT_STATUSES = ['REQUESTED', 'ASSIGNED', 'COLLECTED', 'RECEIVED', 'MISSED'] as const;
export type VisitStatus = typeof VISIT_STATUSES[number];

export const VISIT_LABEL: Record<VisitStatus, string> = {
  REQUESTED: 'مطلوبة',
  ASSIGNED: 'مع الفني',
  COLLECTED: 'تم السحب',
  RECEIVED: 'وصلت المعمل',
  MISSED: 'فاتت',
};

/** Which moves are allowed. Everything else is refused, so a visit cannot skip the door. */
const ALLOWED: Record<VisitStatus, VisitStatus[]> = {
  REQUESTED: ['ASSIGNED', 'MISSED'],
  ASSIGNED: ['COLLECTED', 'MISSED', 'REQUESTED'],
  COLLECTED: ['RECEIVED'],
  RECEIVED: [],
  MISSED: ['REQUESTED'],
};

export function canMove(from: string, to: VisitStatus): boolean {
  return (ALLOWED[from as VisitStatus] ?? []).includes(to);
}

/**
 * Open the visit when a home-collection order is placed, inside the order's transaction.
 *
 * The window comes from the order because it is what the desk sold and what the patient was told;
 * an address with no window is a visit nobody can plan a route around.
 */
export async function visitForOrder(
  tx: Prisma.TransactionClient,
  input: {
    clinicId: string;
    orderId: string;
    patientId: string;
    windowStart: Date;
    windowEnd: Date;
    address: string;
    phone?: string | null;
  },
) {
  return tx.labCollectionVisit.create({
    data: {
      clinicId: input.clinicId,
      orderId: input.orderId,
      patientId: input.patientId,
      status: 'REQUESTED',
      windowStart: input.windowStart,
      windowEnd: input.windowEnd,
      address: input.address,
      phone: input.phone ?? null,
    },
  });
}

/** The day's visits, in route order, with what the collector needs at the door. */
export async function dayVisits(clinicId: string, day: Date, options: { collectorName?: string } = {}) {
  const start = new Date(day);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);

  const visits = await prisma.labCollectionVisit.findMany({
    where: {
      clinicId,
      windowStart: { gte: start, lt: end },
      ...(options.collectorName ? { collectorName: options.collectorName } : {}),
    },
    orderBy: [{ routeOrder: 'asc' }, { windowStart: 'asc' }],
    include: {
      patient: { select: { id: true, name: true, phone: true } },
      order: {
        select: {
          id: true, reportNo: true, priority: true, status: true,
          lines: { select: { id: true, test: { select: { container: true, specimenType: true } } } },
          specimens: { select: { id: true, barcode: true, container: true } },
        },
      },
    },
  });

  return visits.map(v => ({
    id: v.id,
    status: v.status,
    statusLabel: VISIT_LABEL[v.status as VisitStatus] ?? v.status,
    windowStart: v.windowStart,
    windowEnd: v.windowEnd,
    address: v.address,
    phone: v.phone ?? v.patient.phone,
    patient: v.patient,
    collectorName: v.collectorName,
    routeOrder: v.routeOrder,
    order: {
      id: v.order.id,
      reportNo: v.order.reportNo,
      priority: v.order.priority,
      status: v.order.status,
      // tubes, not tests: the collector carries the container, and the sheet leaves the lab
      tubes: [...new Set(v.order.lines.map(l => l.test.container ?? l.test.specimenType))],
      barcodes: v.order.specimens.map(s => ({ barcode: s.barcode, container: s.container })),
      tests: v.order.lines.length,
    },
  }));
}

/** A barcode a label printer can print and a person can read out. */
function barcodeFor(now: Date = new Date()): string {
  const stamp = now.toISOString().slice(2, 10).replace(/-/g, '');
  return `L${stamp}${randomBytes(3).toString('hex').toUpperCase()}`;
}

/**
 * Label the tubes before the collector leaves the lab.
 *
 * A home collector labels the tube at the patient's door, and a report number is not something a
 * scanner reads. So the tubes are created — with their accession barcodes — when the visit is
 * assigned, in the LABELLED state: the label exists, the sample does not yet. Collecting the visit
 * turns them to COLLECTED; accessioning reuses them instead of printing a second set.
 */
export async function labelTubesForVisit(clinicId: string, orderId: string) {
  const order = await prisma.labOrder.findFirst({
    where: { id: orderId, clinicId },
    include: { lines: { include: { test: true } }, specimens: true },
  });
  if (!order) throw new Error('الطلب غير موجود');

  const tubeKey = (type: string, container: string | null | undefined) => `${type}|${container ?? ''}`;
  const have = new Set(order.specimens.map(sp => tubeKey(sp.specimenType, sp.container)));
  const tubes = [...new Map(
    order.lines.map(line => [tubeKey(line.test.specimenType, line.test.container), {
      specimenType: line.test.specimenType, container: line.test.container,
    }]),
  ).values()];

  const created: { barcode: string; container: string | null }[] = [];
  for (const { specimenType, container } of tubes) {
    if (have.has(tubeKey(specimenType, container))) continue;
    let barcode = barcodeFor();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const taken = await prisma.specimen.findUnique({ where: { barcode }, select: { id: true } });
      if (!taken) break;
      barcode = barcodeFor();
    }
    await prisma.specimen.create({
      data: {
        clinicId, orderId, barcode, specimenType, container: container ?? null,
        status: 'LABELLED', collectedAt: null,
      },
    });
    created.push({ barcode, container: container ?? null });
  }
  return created;
}

/** Put a visit on someone's route, at a stop number. */
export async function assignVisit(clinicId: string, visitId: string, input: {
  collectorName: string;
  routeOrder?: number | null;
}) {
  const visit = await prisma.labCollectionVisit.findFirst({ where: { id: visitId, clinicId } });
  if (!visit) throw new Error('الزيارة غير موجودة');
  if (!String(input.collectorName ?? '').trim()) throw new Error('اسم المسؤول عن السحب مطلوب');
  if (!canMove(visit.status, 'ASSIGNED')) throw new Error(`لا يمكن إسناد زيارة حالتها ${VISIT_LABEL[visit.status as VisitStatus] ?? visit.status}`);

  // the labels are printed with the route sheet, so they have to exist before the door
  await labelTubesForVisit(clinicId, visit.orderId);

  return prisma.labCollectionVisit.update({
    where: { id: visit.id },
    data: {
      status: 'ASSIGNED',
      collectorName: String(input.collectorName).trim(),
      routeOrder: input.routeOrder ?? null,
      assignedAt: new Date(),
    },
  });
}

/**
 * The sample is out of the patient's arm and in the collector's box.
 *
 * The order follows to COLLECTED when it was still waiting for a sample; an order that has already
 * moved on keeps its own state, because accessioning is the lab's act and not the road's.
 */
export async function collectVisit(clinicId: string, visitId: string, at: Date = new Date()) {
  return prisma.$transaction(async tx => {
    const visit = await tx.labCollectionVisit.findFirst({ where: { id: visitId, clinicId }, include: { order: true } });
    if (!visit) throw new Error('الزيارة غير موجودة');
    if (!canMove(visit.status, 'COLLECTED')) throw new Error(`لا يمكن تسجيل السحب وزيارة حالتها ${VISIT_LABEL[visit.status as VisitStatus] ?? visit.status}`);

    // the label was printed at assignment; the draw is what makes it a sample
    await tx.specimen.updateMany({
      where: { orderId: visit.orderId, status: 'LABELLED' },
      data: { status: 'COLLECTED', collectedAt: at },
    });

    const updated = await tx.labCollectionVisit.update({
      where: { id: visit.id },
      data: { status: 'COLLECTED', collectedAt: at },
    });
    if (visit.order.status === 'ORDERED') {
      await tx.labOrder.update({ where: { id: visit.orderId }, data: { status: 'COLLECTED' } });
    }
    return updated;
  });
}

/** The box is back at the lab. What happens next is accessioning, not the road. */
export async function receiveVisit(clinicId: string, visitId: string, at: Date = new Date()) {
  const visit = await prisma.labCollectionVisit.findFirst({ where: { id: visitId, clinicId } });
  if (!visit) throw new Error('الزيارة غير موجودة');
  if (!canMove(visit.status, 'RECEIVED')) throw new Error(`لا يمكن تسجيل الوصول وزيارة حالتها ${VISIT_LABEL[visit.status as VisitStatus] ?? visit.status}`);
  return prisma.labCollectionVisit.update({
    where: { id: visit.id },
    data: { status: 'RECEIVED', receivedAt: at },
  });
}

/** Nobody was home, or the address was wrong. The reason is what the desk calls about. */
export async function missVisit(clinicId: string, visitId: string, reason: string) {
  const visit = await prisma.labCollectionVisit.findFirst({ where: { id: visitId, clinicId } });
  if (!visit) throw new Error('الزيارة غير موجودة');
  if (!canMove(visit.status, 'MISSED')) throw new Error(`لا يمكن تسجيل زيارة فائتة وحالتها ${VISIT_LABEL[visit.status as VisitStatus] ?? visit.status}`);
  if (!String(reason ?? '').trim()) throw new Error('مطلوب سبب الزيارة الفايتة');
  return prisma.labCollectionVisit.update({
    where: { id: visit.id },
    data: { status: 'MISSED', missedAt: new Date(), missedReason: String(reason).trim() },
  });
}

/** Rebook a missed visit: back to the desk, with a new window if the patient wants one. */
export async function reopenVisit(clinicId: string, visitId: string, window?: { start: Date; end: Date }) {
  const visit = await prisma.labCollectionVisit.findFirst({ where: { id: visitId, clinicId } });
  if (!visit) throw new Error('الزيارة غير موجودة');
  if (!canMove(visit.status, 'REQUESTED')) throw new Error('الزيارة ليست في حالة تسمح بإعادة الفتح');
  return prisma.labCollectionVisit.update({
    where: { id: visit.id },
    data: {
      status: 'REQUESTED',
      collectorName: null,
      routeOrder: null,
      missedAt: null,
      missedReason: null,
      ...(window ? { windowStart: window.start, windowEnd: window.end } : {}),
    },
  });
}

/** The route sheet: one collector's day, in the order they will drive it. */
export async function routeSheet(clinicId: string, day: Date, collectorName: string) {
  const visits = await dayVisits(clinicId, day, { collectorName });
  return {
    day,
    collectorName,
    visits: visits.filter(v => v.status !== 'RECEIVED'),
    // the sheet carries no result and no value: it is printed and it travels
    clinical: false,
  };
}
