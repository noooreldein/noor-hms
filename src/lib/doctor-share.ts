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
import { prisma } from './db';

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
}

export class ShareError extends Error {
  code: 'NOT_FOUND' | 'ALREADY_EXISTS' | 'BAD_PERIOD';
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
    select: { id: true, shareBp: true, visitFeeMinor: true },
  });
  if (!doctor) throw new ShareError('NOT_FOUND', 'الطبيب غير موجود');

  const [payments, visits] = await Promise.all([
    // collected for this doctor's visits: payments, not invoices
    prisma.payment.findMany({
      where: {
        clinicId, voidedAt: null,
        receivedAt: { gte: from, lt: to },
        invoice: { doctorId },
      },
      select: { amountMinor: true },
    }),
    prisma.appointment.count({
      where: { clinicId, doctorId, deletedAt: null, status: 'COMPLETED', date: { gte: from, lt: to } },
    }),
  ]);

  const baseMinor = payments.reduce((sum, p) => sum + p.amountMinor, 0);
  const shareMinor = Math.round((baseMinor * doctor.shareBp) / 10_000) + doctor.visitFeeMinor * visits;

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
