import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok, pageEnvelope, readPage } from '@/lib/api';
import { summarizePayments } from '@/lib/reports';

/**
 * Payments as rows, newest first — the ledger the reports are computed from.
 * Filters: from/to (ISO dates), method, doctorId, invoiceId, includeVoided.
 */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const page = readPage(req);
  const params = new URL(req.url).searchParams;

  const from = params.get('from');
  const to = params.get('to');
  const method = params.get('method');
  const doctorId = params.get('doctorId');
  const invoiceId = params.get('invoiceId');
  const includeVoided = params.get('includeVoided') === '1';

  const where = {
    clinicId: cid,
    ...(includeVoided ? {} : { voidedAt: null }),
    ...(method ? { method: method as never } : {}),
    ...(doctorId ? { doctorId } : {}),
    ...(invoiceId ? { invoiceId } : {}),
    ...(from || to ? {
      receivedAt: {
        ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
        ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
      },
    } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where, orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }], skip: page.skip, take: page.take,
      include: {
        patient: { select: { name: true } },
        doctor: { select: { name: true } },
        invoice: { select: { number: true, totalMinor: true } },
      },
    }),
    prisma.payment.count({ where }),
  ]);

  return ok({
    ...pageEnvelope(rows, total, page),
    totals: summarizePayments(rows),
  });
}
