/**
 * What the clinic owes a doctor.
 *
 * An owner works this out by hand at the end of every month, from the visits that
 * happened and the money that came in for them. The rule a clinic actually
 * agrees is one of three: a percentage of what was collected, a fixed fee per
 * completed visit, or both. So the rule lives on the doctor as those two numbers,
 * and the sum is computed here rather than typed.
 *
 * The base is money collected, not money invoiced: a share of an invoice nobody
 * paid is a number the clinic cannot hand over. Each payout stores the rule it
 * was computed with, so changing the rule tomorrow cannot rewrite last month.
 */
import type { Prisma } from '@prisma/client';
import { prisma } from './db';
import { fmtDate } from './format';

export interface ShareBreakdownRow {
  category: string;
  baseMinor: number;
  shareBp: number;
  visitFeeMinor: number;
  visits: number;
  shareMinor: number;
}

export interface ShareSummary {
  doctorId: string;
  from: string;
  to: string;
  baseMinor: number;
  shareBp: number;
  visitFeeMinor: number;
  visits: number;
  shareMinor: number;
  adjustmentsMinor: number;
  totalMinor: number;
  /// What each category contributed, and which rule priced it
  breakdown: ShareBreakdownRow[];
}

export class ShareError extends Error {
  code: 'NOT_FOUND' | 'ALREADY_EXISTS' | 'BAD_PERIOD' | 'OVERLAPS';
  constructor(code: ShareError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

export async function doctorShareSummary(params: {
  clinicId: string; doctorId: string; from: Date; to: Date; adjustmentsMinor?: number;
}): Promise<ShareSummary> {
  const { clinicId, doctorId, from, to, adjustmentsMinor = 0 } = params;
  const doctor = await prisma.doctor.findFirst({
    where: { id: doctorId, clinicId },
    select: {
      id: true, shareBp: true, visitFeeMinor: true,
      shareRules: { select: { category: true, shareBp: true, visitFeeMinor: true } },
    },
  });
  if (!doctor) throw new ShareError('NOT_FOUND', 'الطبيب غير موجود');

  // ---- the base, per category -------------------------------------------------
  // Money is attributed through the invoice line's service, so a payment lands
  // in a category because of what was billed rather than because of what the
  // line happened to say. A hand-typed line has no service, and falls back to
  // CONSULTATION instead of being guessed into something else.
  const payments = await prisma.payment.findMany({
    where: {
      clinicId, voidedAt: null, receivedAt: { gte: from, lt: to },
      invoice: { doctorId },
    },
    select: { amountMinor: true, invoiceId: true },
  });

  const invoiceIds = [...new Set(payments.map(p => p.invoiceId))];
  const invoices = invoiceIds.length
    ? await prisma.invoice.findMany({
        where: { id: { in: invoiceIds } },
        select: {
          id: true, totalMinor: true,
          lines: { select: { lineTotalMinor: true, service: { select: { category: true } } } },
        },
      })
    : [];
  const linesByInvoice = new Map(invoices.map(i => [i.id, i]));

  const baseByCategory = new Map<string, number>();
  const add = (category: string, minor: number) =>
    baseByCategory.set(category, (baseByCategory.get(category) ?? 0) + minor);

  for (const payment of payments) {
    const invoice = linesByInvoice.get(payment.invoiceId);
    const lines = invoice?.lines ?? [];
    const lineTotal = lines.reduce((sum, l) => sum + l.lineTotalMinor, 0);
    if (!lines.length || lineTotal <= 0) {
      add('CONSULTATION', payment.amountMinor);
      continue;
    }
    // a payment on a mixed invoice is split the way the invoice is split
    let allocated = 0;
    lines.forEach((line, index) => {
      const category = line.service?.category ?? 'CONSULTATION';
      const share = index === lines.length - 1
        ? payment.amountMinor - allocated
        : Math.round((payment.amountMinor * line.lineTotalMinor) / lineTotal);
      allocated += share;
      add(category, share);
    });
  }

  // ---- visits, per category ---------------------------------------------------
  const appointments = await prisma.appointment.findMany({
    where: { clinicId, doctorId, deletedAt: null, status: 'COMPLETED', date: { gte: from, lt: to } },
    select: { service: { select: { category: true } } },
  });
  const visitsByCategory = new Map<string, number>();
  for (const appointment of appointments) {
    const category = appointment.service?.category ?? 'CONSULTATION';
    visitsByCategory.set(category, (visitsByCategory.get(category) ?? 0) + 1);
  }

  // ---- price each category with its override, or the doctor's own rule --------
  const overrides = new Map(doctor.shareRules.map(r => [r.category, r]));
  const categories = [...new Set([...baseByCategory.keys(), ...visitsByCategory.keys()])].sort();

  const breakdown: ShareBreakdownRow[] = categories.map(category => {
    const override = overrides.get(category);
    const shareBp = override?.shareBp ?? doctor.shareBp;
    const visitFeeMinor = override?.visitFeeMinor ?? doctor.visitFeeMinor;
    const baseMinor = baseByCategory.get(category) ?? 0;
    const visits = visitsByCategory.get(category) ?? 0;
    return {
      category,
      baseMinor,
      shareBp,
      visitFeeMinor,
      visits,
      shareMinor: Math.round((baseMinor * shareBp) / 10_000) + visitFeeMinor * visits,
    };
  });

  const baseMinor = breakdown.reduce((sum, r) => sum + r.baseMinor, 0);
  const visits = breakdown.reduce((sum, r) => sum + r.visits, 0);
  const shareMinor = breakdown.reduce((sum, r) => sum + r.shareMinor, 0);

  return {
    doctorId,
    from: from.toISOString(),
    to: to.toISOString(),
    baseMinor,
    shareBp: doctor.shareBp,
    visitFeeMinor: doctor.visitFeeMinor,
    visits,
    shareMinor,
    adjustmentsMinor,
    totalMinor: shareMinor + adjustmentsMinor,
    breakdown,
  };
}

export async function createPayout(params: {
  clinicId: string; doctorId: string; periodStart: Date; periodEnd: Date;
  adjustmentsMinor?: number; note?: string | null; userId: string;
}) {
  const { clinicId, doctorId, periodStart, periodEnd, adjustmentsMinor = 0, note, userId } = params;
  if (!(periodStart < periodEnd)) throw new ShareError('BAD_PERIOD', 'بداية الفترة لازم تكون قبل نهايتها');

  const existing = await prisma.doctorPayout.findFirst({
    where: { doctorId, periodStart, periodEnd },
    select: { id: true },
  });
  if (existing) throw new ShareError('ALREADY_EXISTS', 'فيه مستخلص للطبيب عن الفترة دي بالفعل');

  // A period that overlaps one already raised pays the same days twice: the same visits,
  // the same collections, a second time. Refusing only an identical period was the
  // narrowest case of that, and the shape is already in the demo data — 29/11–06/12 and
  // 06/12–14/12 sitting next to a December window of 01/12–01/01.
  //
  // Half-open [start, end): two periods that touch (…–06/12 then 06/12–…) do not overlap,
  // which is how a clinic splits a month into weeks. Dates come from DateTime columns, so
  // this compares instants rather than strings; an unparseable period never reaches here,
  // because createPayout refuses it above and the route refuses it before that.
  const overlapping = await prisma.doctorPayout.findFirst({
    where: { doctorId, periodStart: { lt: periodEnd }, periodEnd: { gt: periodStart } },
    orderBy: { periodStart: 'asc' },
    select: { id: true, periodStart: true, periodEnd: true },
  });
  if (overlapping) {
    throw new ShareError(
      'OVERLAPS',
      `فيه مستخلص للطبيب من ${fmtDate(overlapping.periodStart)} إلى ${fmtDate(overlapping.periodEnd)} — `
      + 'الفترة اللي بتحاول تعملها بتتقاطع معاه، يعني نفس الأيام هتتصرف مرتين.',
    );
  }

  const summary = await doctorShareSummary({ clinicId, doctorId, from: periodStart, to: periodEnd, adjustmentsMinor });
  return prisma.doctorPayout.create({
    data: {
      clinicId, doctorId, periodStart, periodEnd,
      baseMinor: summary.baseMinor,
      shareBp: summary.shareBp,
      visitFeeMinor: summary.visitFeeMinor,
      visits: summary.visits,
      shareMinor: summary.shareMinor,
      adjustmentsMinor,
      totalMinor: summary.totalMinor,
      breakdown: summary.breakdown as unknown as Prisma.InputJsonValue,
      note: note ?? null,
      createdById: userId,
    },
  });
}

export async function payPayout(params: { clinicId: string; payoutId: string }) {
  const payout = await prisma.doctorPayout.findFirst({ where: { id: params.payoutId, clinicId: params.clinicId } });
  if (!payout) throw new ShareError('NOT_FOUND', 'المستخلص غير موجود');
  if (payout.status === 'paid') return { alreadyPaid: true as const, payout };
  const updated = await prisma.doctorPayout.update({
    where: { id: payout.id },
    data: { status: 'paid', paidAt: new Date() },
  });
  return { alreadyPaid: false as const, payout: updated };
}
