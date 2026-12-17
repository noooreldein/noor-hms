/**
 * The referring doctor's view of the lab.
 *
 * A doctor outside the lab sees the orders they sent and the reports the lab has released — nothing
 * else in the clinic, and never a draft. The scope lives in the queries here, not on the screen: an
 * order that is not this doctor's does not exist for them, and an unreleased result has no value to
 * show.
 */
import { prisma } from '@/lib/db';
import { createOrder } from '@/lib/lab/orders';

/** Results keyed by order line, for the lines of the orders in hand. */
async function resultsFor(orderLineIds: string[]) {
  if (!orderLineIds.length) return new Map<string, { status: string; valueNumeric: number | null; valueText: string | null; unit: string | null; rangeLow: number | null; rangeHigh: number | null; releasedAt: Date | null }>();
  const rows = await prisma.labResult.findMany({
    where: { orderLineId: { in: orderLineIds } },
    select: {
      orderLineId: true, status: true, valueNumeric: true, valueText: true, unit: true,
      rangeLow: true, rangeHigh: true, releasedAt: true, authorisedAt: true, authorisedById: true,
    },
  });
  // the name of whoever signed it out: a released report without a name is a number nobody owns
  const approverIds = [...new Set(rows.map(r => r.authorisedById).filter(Boolean) as string[])];
  const approvers = approverIds.length
    ? await prisma.user.findMany({ where: { id: { in: approverIds } }, select: { id: true, name: true } })
    : [];
  const nameOf = new Map(approvers.map(u => [u.id, u.name]));
  return new Map(rows.map(r => [r.orderLineId, { ...r, approvedBy: r.authorisedById ? nameOf.get(r.authorisedById) ?? null : null }]));
}

/** The doctor's own orders, newest first, with the report state. */
export async function doctorOrders(clinicId: string, doctorId: string) {
  const orders = await prisma.labOrder.findMany({
    where: { clinicId, orderingDoctorId: doctorId, deletedAt: null },
    orderBy: [{ orderedAt: 'desc' }, { id: 'desc' }],
    take: 100,
    include: {
      patient: { select: { id: true, name: true, gender: true, birthDate: true } },
      lines: { select: { id: true, nameArSnapshot: true } },
    },
  });
  const results = await resultsFor(orders.flatMap(o => o.lines.map(l => l.id)));
  return orders.map(o => {
    const states = o.lines.map(l => results.get(l.id)).filter(Boolean) as { status: string }[];
    return {
      id: o.id,
      reportNo: o.reportNo,
      status: o.status,
      priority: o.priority,
      orderedAt: o.orderedAt,
      patient: o.patient,
      tests: o.lines.map(l => l.nameArSnapshot ?? '—'),
      // the doctor learns whether a report is out; the values exist only once it is released
      released: states.length > 0 && states.every(r => r.status === 'RELEASED'),
    // who signed the report out and when: the reader most needs the name, not only the state
    approvedBy: states.map(r => (r as any).approvedBy).find(Boolean) ?? null,
    approvedAt: states.map(r => (r as any).authorisedAt).find(Boolean) ?? null,
    releasedAt: states.map(r => (r as any).releasedAt).find(Boolean) ?? null,
    };
  });
}

/**
 * One order, with values only for results the lab has released.
 *
 * A result that is entered but not signed out is a draft: the doctor sees that the work is done and
 * that the report is not out, and no numbers.
 */
export async function doctorOrder(clinicId: string, doctorId: string, orderId: string) {
  const order = await prisma.labOrder.findFirst({
    where: { id: orderId, clinicId, orderingDoctorId: doctorId, deletedAt: null },
    include: {
      patient: { select: { id: true, name: true, gender: true, birthDate: true, phone: true, fileNo: true } },
      lines: { orderBy: { id: 'asc' } },
      // the paper carries order, collection, lab receipt and release as four separate facts, and
      // the screen must not be shorter than the paper
      specimens: { select: { collectedAt: true, receivedAt: true }, orderBy: [{ collectedAt: 'asc' }, { id: 'asc' }] },
    },
  });
  if (!order) return null;
  const results = await resultsFor(order.lines.map(l => l.id));
  const states = order.lines.map(l => results.get(l.id)).filter(Boolean) as { status: string }[];
  const doctor = order.orderingDoctorId
    ? await prisma.doctor.findUnique({ where: { id: order.orderingDoctorId }, select: { name: true, specialty: true } })
    : null;

  return {
    id: order.id,
    reportNo: order.reportNo,
    status: order.status,
    priority: order.priority,
    orderedAt: order.orderedAt,
    collectedAt: order.specimens.find(sp => sp.collectedAt)?.collectedAt ?? null,
    receivedAt: order.specimens.find(sp => sp.receivedAt)?.receivedAt ?? null,
    patient: order.patient,
    doctor,
    released: states.length > 0 && states.every(r => r.status === 'RELEASED'),
    // who signed the report out and when: the reader most needs the name, not only the state
    approvedBy: states.map(r => (r as any).approvedBy).find(Boolean) ?? null,
    approvedAt: states.map(r => (r as any).authorisedAt).find(Boolean) ?? null,
    releasedAt: states.map(r => (r as any).releasedAt).find(Boolean) ?? null,
    tests: order.lines.map(l => {
      const r = results.get(l.id);
      if (!r) return { id: l.id, name: l.nameArSnapshot ?? '—', unit: l.unitSnapshot, result: null };
      if (r.status !== 'RELEASED') return { id: l.id, name: l.nameArSnapshot ?? '—', unit: l.unitSnapshot, result: { pending: true, status: r.status } };
      return {
        id: l.id,
        name: l.nameArSnapshot ?? '—',
        unit: r.unit ?? l.unitSnapshot,
        result: {
          pending: false,
          status: r.status,
          value: r.valueNumeric != null ? String(r.valueNumeric) : r.valueText,
          unit: r.unit ?? l.unitSnapshot,
          rangeLow: r.rangeLow,
          rangeHigh: r.rangeHigh,
          releasedAt: r.releasedAt,
        },
      };
    }),
  };
}

/** The patients this doctor has sent to the lab: the only ones a new order can name. */
export async function doctorPatients(clinicId: string, doctorId: string) {
  const orders = await prisma.labOrder.findMany({
    where: { clinicId, orderingDoctorId: doctorId, deletedAt: null },
    select: { patientId: true, patient: { select: { id: true, name: true, phone: true } } },
    distinct: ['patientId'],
    orderBy: [{ orderedAt: 'desc' }, { id: 'desc' }],
  });
  return orders.map(o => o.patient);
}

/** A doctor orders only for a patient already theirs. */
export async function doctorPlaceOrder(clinicId: string, doctorId: string, input: { patientId: string; testIds: string[] }) {
  const owns = await prisma.labOrder.findFirst({
    where: { clinicId, orderingDoctorId: doctorId, patientId: input.patientId },
    select: { id: true },
  });
  if (!owns) throw new Error('هذا المريض ليس من مرضاك — تواصل مع المعمل لإضافته');
  return createOrder(clinicId, { patientId: input.patientId, testIds: input.testIds, orderingDoctorId: doctorId });
}
