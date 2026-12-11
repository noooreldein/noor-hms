import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, pageEnvelope, readPage } from '@/lib/api';
import { required } from '@/lib/validation';
import { nextInvoiceNumber } from '@/lib/invoice-number';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { invoiceInclude, parseInvoiceBody, serializeInvoice } from '@/lib/invoices';
import { invoiceQuotaError } from '@/lib/license';
import { monthStart } from '@/lib/time';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const page = readPage(req);
  const params = new URL(req.url).searchParams;

  const status = params.get('status');
  const patientId = params.get('patientId');
  const from = params.get('from');
  const to = params.get('to');
  const q = params.get('q')?.trim();

  const where = {
    clinicId: cid,
    ...NOT_DELETED,
    patient: { deletedAt: null, ...(q ? { name: { contains: q } } : {}) },
    ...(status ? { status: status as never } : {}),
    ...(patientId ? { patientId } : {}),
    ...(from || to ? {
      issuedAt: {
        ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
        ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
      },
    } : {}),
  };

  const [rows, total, sums] = await Promise.all([
    prisma.invoice.findMany({
      where, include: invoiceInclude, orderBy: { issuedAt: 'desc' },
      skip: page.skip, take: page.take,
    }),
    prisma.invoice.count({ where }),
    // totals over the whole filtered set, not just the page on screen
    prisma.invoice.aggregate({ where, _sum: { totalMinor: true, paidMinor: true } }),
  ]);

  const invoicedMinor = sums._sum.totalMinor ?? 0;
  const paidMinor = sums._sum.paidMinor ?? 0;

  return ok({
    ...pageEnvelope(rows.map(serializeInvoice), total, page),
    summary: {
      invoicedMinor,
      paidMinor,
      outstandingMinor: Math.max(0, invoicedMinor - paidMinor),
    },
  });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.patientId)) return bad('اختر المريض');

  const parsed = parseInvoiceBody(body);
  if (!parsed.ok) return bad(parsed.error);
  const { lines, totals } = parsed.value;
  if (totals.totalMinor <= 0) return bad('إجمالي الفاتورة لازم يكون أكبر من صفر');

  // Package limit: how many invoices this plan may issue in a calendar month.
  // Checked here, on the server, so it cannot be bypassed from the browser.
  const usedThisMonth = await prisma.invoice.count({
    where: { clinicId: cid, ...NOT_DELETED, issuedAt: { gte: monthStart() } },
  });
  const quota = invoiceQuotaError(usedThisMonth);
  if (quota) return bad(quota, 402);

  const patient = await prisma.patient.findFirst({
    where: { id: body.patientId, clinicId: cid, ...NOT_DELETED },
  });
  if (!patient) return bad('مريض غير صالح');

  const doctorId = body.doctorId ? String(body.doctorId) : null;
  if (doctorId) {
    const doctor = await prisma.doctor.findFirst({ where: { id: doctorId, clinicId: cid } });
    if (!doctor) return bad('طبيب غير صالح');
  }

  // the number is reserved from a per-clinic counter inside the same
  // transaction as the insert, so a delete can never free a number for reuse
  // and a rolled-back create never leaves a gap
  const invoice = await prisma.$transaction(async tx => {
    const number = await nextInvoiceNumber(tx, cid);
    return tx.invoice.create({
      data: {
        clinicId: cid,
        patientId: body.patientId,
        doctorId,
        number,
        subtotalMinor: totals.subtotalMinor,
        discountMinor: totals.discountMinor,
        discountBp: parsed.value.rules.discountBp ?? 0,
        taxMinor: totals.taxMinor,
        taxBp: parsed.value.rules.taxBp ?? 0,
        totalMinor: totals.totalMinor,
        paidMinor: 0,
        status: 'UNPAID',
        dueAt: body.dueAt ? new Date(body.dueAt) : null,
        lines: {
          create: lines.map(l => ({
            description: l.description, qty: l.qty, unitMinor: l.unitMinor,
            lineTotalMinor: l.lineTotalMinor, position: l.position,
          })),
        },
      },
      include: invoiceInclude,
    });
  });

  await recordAudit({
    clinicId: cid,
    actor: userActor(session),
    action: 'CREATE',
    entity: 'Invoice',
    entityId: invoice.id,
    patientId: invoice.patientId,
    after: pickAuditFields('Invoice', invoice as unknown as Record<string, unknown>),
    ...requestMeta(req),
  });

  return ok(serializeInvoice(invoice));
}
