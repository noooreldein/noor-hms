/**
 * The patient's view of the lab.
 *
 * A patient sees the orders placed for them and the reports the lab has released — nothing else, and
 * never a draft. The scope lives in the query: an order that is not this patient's does not exist for
 * them. Nothing here interprets a value: the page carries what the released report carries.
 */
import { prisma } from '@/lib/db';
import { balanceOf, METHOD_LABEL, type PaymentMethod } from '@/lib/lab/billing';

interface ResultRow {
  orderLineId: string;
  status: string;
  valueNumeric: number | null;
  valueText: string | null;
  unit: string | null;
  rangeLow: number | null;
  rangeHigh: number | null;
  releasedAt: Date | null;
  authorisedAt: Date | null;
  authorisedById: string | null;
  approvedBy?: string | null;
}

async function resultsFor(orderLineIds: string[]): Promise<Map<string, ResultRow>> {
  if (!orderLineIds.length) return new Map();
  const rows = await prisma.labResult.findMany({
    where: { orderLineId: { in: orderLineIds } },
    select: {
      orderLineId: true, status: true, valueNumeric: true, valueText: true, unit: true,
      rangeLow: true, rangeHigh: true, releasedAt: true, authorisedAt: true, authorisedById: true,
    },
  });
  const ids = [...new Set(rows.map(r => r.authorisedById).filter(Boolean) as string[])];
  const people = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nameOf = new Map(people.map(u => [u.id, u.name]));
  return new Map(rows.map(r => [r.orderLineId, { ...r, approvedBy: r.authorisedById ? nameOf.get(r.authorisedById) ?? null : null }]));
}

/** The patient's own orders, newest first, with the report state. */
export async function patientOrders(patientUserId: string) {
  const orders = await prisma.labOrder.findMany({
    where: { patient: { patientUserId, deletedAt: null }, deletedAt: null },
    orderBy: [{ orderedAt: 'desc' }, { id: 'desc' }],
    take: 100,
    include: {
      patient: { select: { name: true, fileNo: true } },
      lines: { select: { id: true, nameArSnapshot: true } },
    },
  });
  const results = await resultsFor(orders.flatMap(o => o.lines.map(l => l.id)));
  return orders.map(o => {
    const states = o.lines.map(l => results.get(l.id)).filter(Boolean) as ResultRow[];
    return {
      id: o.id,
      reportNo: o.reportNo,
      status: o.status,
      orderedAt: o.orderedAt,
      fileNo: o.patient.fileNo,
      tests: o.lines.map(l => l.nameArSnapshot ?? '—'),
      released: states.length > 0 && states.every(r => r.status === 'RELEASED'),
    };
  });
}

/**
 * One report, with values only for what the lab released.
 *
 * A result entered but not signed out shows no value and no range, and the page says why in words: a
 * patient reading a draft would be reading a number the lab has not signed.
 */
export async function patientOrder(patientUserId: string, orderId: string) {
  const order = await prisma.labOrder.findFirst({
    where: { id: orderId, patient: { patientUserId, deletedAt: null }, deletedAt: null },
    include: {
      patient: { select: { name: true, gender: true, birthDate: true, fileNo: true } },
      lines: { orderBy: { id: 'asc' } },
      specimens: { select: { collectedAt: true, receivedAt: true }, orderBy: [{ collectedAt: 'asc' }, { id: 'asc' }] },
    },
  });
  if (!order) return null;
  const results = await resultsFor(order.lines.map(l => l.id));
  const states = order.lines.map(l => results.get(l.id)).filter(Boolean) as ResultRow[];
  const released = states.length > 0 && states.every(r => r.status === 'RELEASED');
  const clinic = await prisma.clinic.findUnique({ where: { id: order.clinicId }, select: { name: true, address: true, phone: true, numeralStyle: true } });

  return {
    id: order.id,
    reportNo: order.reportNo,
    status: order.status,
    orderedAt: order.orderedAt,
    collectedAt: order.specimens.find(s => s.collectedAt)?.collectedAt ?? null,
    receivedAt: order.specimens.find(s => s.receivedAt)?.receivedAt ?? null,
    releasedAt: states.map(r => r.releasedAt).find(Boolean) ?? null,
    approvedBy: states.map(r => r.approvedBy).find(Boolean) ?? null,
    approvedAt: states.map(r => r.authorisedAt).find(Boolean) ?? null,
    released,
    patient: order.patient,
    lab: clinic,
    tests: order.lines.map(l => {
      const r = results.get(l.id);
      const base = { id: l.id, name: l.nameArSnapshot ?? '—', unit: l.unitSnapshot };
      if (!r) return { ...base, result: null };
      if (r.status !== 'RELEASED') return { ...base, result: { pending: true as const, status: r.status } };
      return {
        ...base,
        result: {
          pending: false as const,
          value: r.valueNumeric != null ? String(r.valueNumeric) : r.valueText,
          unit: r.unit ?? l.unitSnapshot,
          rangeLow: r.rangeLow,
          rangeHigh: r.rangeHigh,
        },
      };
    }),
  };
}

/**
 * What the patient owes, from the lab's own invoices.
 *
 * The clinic edition's patient portal reads the clinic `Invoice` table, which a lab never writes: a
 * lab patient there saw «لا توجد بيانات بعد» while their bill sat at the desk. This reads
 * `LabInvoice` and nothing else, and the scope is in the query — an invoice that is not this
 * patient's does not exist for them.
 *
 * The figure shown is the patient's share minus what has been paid against it, computed by the same
 * `balanceOf` the desk uses, so the screen and the receipt cannot disagree. No total is invented
 * here: what the desk billed, what the desk took, and the difference.
 */
export async function patientLabInvoices(patientUserId: string) {
  const invoices = await prisma.labInvoice.findMany({
    // a voided invoice is not a bill: it is not owed, and it is not listed
    where: { patient: { patientUserId, deletedAt: null }, status: { not: 'VOID' } },
    orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
    take: 100,
    include: {
      order: { select: { id: true, reportNo: true, orderedAt: true, lines: { select: { nameArSnapshot: true } } } },
      payments: { select: { amountMinor: true } },
    },
  });
  const lab = invoices.length
    ? await prisma.clinic.findUnique({ where: { id: invoices[0].clinicId }, select: { numeralStyle: true } })
    : null;
  return invoices.map(inv => {
    const paid = inv.payments.reduce((sum, p) => sum + p.amountMinor, 0);
    return {
      id: inv.id,
      number: inv.number,
      issuedAt: inv.issuedAt,
      status: inv.status,
      numeralStyle: lab?.numeralStyle ?? 'LATIN',
      reportNo: inv.order.reportNo,
      orderedAt: inv.order.orderedAt,
      tests: inv.order.lines.map(l => l.nameArSnapshot ?? '—'),
      totalMinor: inv.totalMinor,
      ...balanceOf(inv, paid),
    };
  });
}

/** One bill, with the lines the desk billed and the receipts the lab issued. */
export async function patientLabInvoice(patientUserId: string, invoiceId: string) {
  const inv = await prisma.labInvoice.findFirst({
    where: { id: invoiceId, patient: { patientUserId, deletedAt: null }, status: { not: 'VOID' } },
    include: {
      order: {
        select: {
          id: true, reportNo: true, orderedAt: true, homeCollection: true, homeFeeMinor: true,
          lines: { select: { id: true, priceMinor: true, nameArSnapshot: true, unitSnapshot: true } },
        },
      },
      payments: { orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }] },
    },
  });
  if (!inv) return null;
  const paid = inv.payments.reduce((sum, p) => sum + p.amountMinor, 0);
  const lab = await prisma.clinic.findUnique({
    where: { id: inv.clinicId }, select: { name: true, phone: true, numeralStyle: true },
  });
  return {
    id: inv.id,
    number: inv.number,
    issuedAt: inv.issuedAt,
    status: inv.status,
    settledAt: inv.settledAt,
    order: {
      id: inv.order.id,
      reportNo: inv.order.reportNo,
      orderedAt: inv.order.orderedAt,
      homeCollection: inv.order.homeCollection,
      homeFeeMinor: inv.order.homeFeeMinor,
      lines: inv.order.lines,
    },
    subtotalMinor: inv.subtotalMinor,
    discountMinor: inv.discountMinor,
    discountReason: inv.discountReason,
    discountByName: inv.discountByName,
    taxMinor: inv.taxMinor,
    totalMinor: inv.totalMinor,
    patientShareMinor: inv.patientShareMinor,
    payerShareMinor: inv.payerShareMinor,
    payerName: inv.payerName,
    payments: inv.payments.map(p => ({
      id: p.id,
      receiptNo: p.receiptNo,
      amountMinor: p.amountMinor,
      method: p.method,
      methodLabel: METHOD_LABEL[p.method as PaymentMethod] ?? p.method,
      receivedAt: p.receivedAt,
      receivedByName: p.receivedByName,
    })),
    lab,
    ...balanceOf(inv, paid),
  };
}
