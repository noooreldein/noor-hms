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

/** One credit note as the doctor's statement shows it: the document, and the share it took back. */
export interface ShareCreditLine {
  invoiceNumber: string;
  noteNumber: string;
  category: string;
  /// the money the note reversed
  amountMinor: number;
  /// the part of the doctor's share that went with it
  shareMinor: number;
  issuedAt: string;
}

/** A period whose statement was already raised, and a note that landed after it. */
export interface ShareChangedAfterPayout {
  payoutId: string;
  raisedAt: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  /// what the late note took off this period's share
  shareMinor: number;
  creditedMinor: number;
  noteNumbers: string[];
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
  /// money collected before credit notes
  grossBaseMinor: number;
  /// money reversed by credit notes issued against this doctor's invoices
  creditedMinor: number;
  /// the share those notes took back, one line each, so the doctor can read why
  creditLines: ShareCreditLine[];
  /// set when a note landed on a period whose statement had already been raised: the payout
  /// is a snapshot and did not move, and the page says so instead of showing a different
  /// number with no explanation
  changedAfterPayout: ShareChangedAfterPayout | null;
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

  // ---- credit notes: money that came back -------------------------------------
  // A note reverses money that was collected, so the base it was computed on shrinks and the
  // doctor's share shrinks with it — the visit it billed did not happen. The reversal is
  // computed from the same base the rest of the statement uses (cash collected on this
  // doctor's invoices), never subtracted from a payout, and it is shown as its own line so a
  // smaller number can explain itself.
  const creditNotes = invoiceIds.length
    ? await prisma.creditNote.findMany({
        where: { clinicId, deletedAt: null, invoiceId: { in: invoiceIds } },
        select: {
          number: true, amountMinor: true, issuedAt: true, invoiceId: true,
          invoice: { select: { number: true } },
        },
        orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }],
      })
    : [];

  const grossBaseByCategory = new Map(baseByCategory);
  const creditLines: ShareCreditLine[] = [];
  for (const note of creditNotes) {
    const invoice = linesByInvoice.get(note.invoiceId);
    const lines = invoice?.lines ?? [];
    const lineTotal = lines.reduce((sum, l) => sum + l.lineTotalMinor, 0);
    if (!lines.length || lineTotal <= 0) {
      add('CONSULTATION', -note.amountMinor);
      creditLines.push({
        invoiceNumber: note.invoice.number, noteNumber: note.number, category: 'CONSULTATION',
        amountMinor: note.amountMinor, shareMinor: 0, issuedAt: note.issuedAt.toISOString(),
      });
      continue;
    }
    // the note is split across the invoice's categories the same way a payment is, so the
    // reversal lands where the money was attributed rather than in one lump
    let allocated = 0;
    lines.forEach((line, index) => {
      const category = line.service?.category ?? 'CONSULTATION';
      const share = index === lines.length - 1
        ? note.amountMinor - allocated
        : Math.round((note.amountMinor * line.lineTotalMinor) / lineTotal);
      allocated += share;
      add(category, -share);
      creditLines.push({
        invoiceNumber: note.invoice.number, noteNumber: note.number, category,
        amountMinor: share, shareMinor: 0, issuedAt: note.issuedAt.toISOString(),
      });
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
    // the rule prices what was collected; the credit notes are subtracted as their own lines
    // below, so the reader can see both halves of the arithmetic
    const baseMinor = grossBaseByCategory.get(category) ?? 0;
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

  // each credit line carries the share its own money would have earned, priced with the same
  // rule as its category, so the lines and the total are computed from one rule
  const ruleFor = (category: string) => {
    const override = overrides.get(category);
    return {
      shareBp: override?.shareBp ?? doctor.shareBp,
      visitFeeMinor: override?.visitFeeMinor ?? doctor.visitFeeMinor,
    };
  };
  const pricedCreditLines = creditLines.map(line => ({
    ...line,
    shareMinor: Math.round((line.amountMinor * ruleFor(line.category).shareBp) / 10_000),
  }));

  const grossBaseMinor = breakdown.reduce((sum, r) => sum + r.baseMinor, 0);
  const creditedMinor = pricedCreditLines.reduce((sum, l) => sum + l.amountMinor, 0);
  // what the doctor is actually paid on: collected, less what the notes reversed
  const baseMinor = Math.max(0, grossBaseMinor - creditedMinor);

  // ---- did this period move after its statement was raised? --------------------
  // The reversal belongs to the period the money was collected in, so a note issued later can
  // change a period that was already paid out. The payout is a snapshot and stays as it was;
  // this flag is what stops a reader seeing a number they remember with no explanation.
  const payoutsInPeriod = await prisma.doctorPayout.findMany({
    where: { clinicId, doctorId, periodStart: { lt: to }, periodEnd: { gt: from } },
    orderBy: [{ periodStart: 'desc' }, { id: 'desc' }],
    select: { id: true, createdAt: true, periodStart: true, periodEnd: true, status: true },
  });
  let changedAfterPayout: ShareChangedAfterPayout | null = null;
  for (const payout of payoutsInPeriod) {
    const late = pricedCreditLines.filter(l => new Date(l.issuedAt) > payout.createdAt);
    if (!late.length) continue;
    changedAfterPayout = {
      payoutId: payout.id,
      raisedAt: payout.createdAt.toISOString(),
      periodStart: payout.periodStart.toISOString(),
      periodEnd: payout.periodEnd.toISOString(),
      status: payout.status,
      shareMinor: late.reduce((sum, l) => sum + l.shareMinor, 0),
      creditedMinor: late.reduce((sum, l) => sum + l.amountMinor, 0),
      noteNumbers: [...new Set(late.map(l => l.noteNumber))],
    };
    break;
  }
  const visits = breakdown.reduce((sum, r) => sum + r.visits, 0);
  // the total is what the breakdown pays minus what the notes took back: the two sides of the
  // statement are the same arithmetic, so a breakdown that did not add up could not be built
  const shareMinor = breakdown.reduce((sum, r) => sum + r.shareMinor, 0)
    - pricedCreditLines.reduce((sum, l) => sum + l.shareMinor, 0);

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
    grossBaseMinor,
    creditedMinor,
    creditLines: pricedCreditLines,
    changedAfterPayout,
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
  if (existing) throw new ShareError('ALREADY_EXISTS', 'يوجد مستخلص للطبيب عن هذه الفترة بالفعل');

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
    orderBy: [{ periodStart: 'asc' }, { id: 'asc' }],
    select: { id: true, periodStart: true, periodEnd: true },
  });
  if (overlapping) {
    throw new ShareError(
      'OVERLAPS',
      `فيه مستخلص للطبيب من ${fmtDate(overlapping.periodStart)} إلى ${fmtDate(overlapping.periodEnd)} — `
      + 'الفترة التي تحاول إعدادها تتقاطع معه، أي أن الأيام نفسها ستُصرف مرتين.',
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
