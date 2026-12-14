import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { dueDateFor, isOverdue, outstandingOf } from '@/lib/invoice-status';
import { requireSession } from '@/lib/auth';
import { bad, ok, pageEnvelope, readPage } from '@/lib/api';
import { required } from '@/lib/validation';
import { reallocatePayer } from '@/lib/payers';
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

  // The cards describe the period; the table describes the filter. A filter narrows the
  // list a cashier is working through, it does not change what the month did: with
  // «غير مدفوعة» selected, «إجمالي الفواتير» read 1,750 instead of 6,570 and «محصّل»
  // read 0.00 while the month had collected 4,680 — a card that says the product is
  // empty. So the search, the status and the patient narrow the rows, and only the date
  // range narrows the totals.
  const periodWhere = {
    clinicId: cid,
    ...NOT_DELETED,
    patient: { deletedAt: null },
    ...(from || to ? {
      issuedAt: {
        ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
        ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
      },
    } : {}),
  };

  // A resolution filter is not a status filter: «محتاج إشعار دائن» is a decision owed on an
  // invoice whose money status is still UNPAID, so it narrows by the cancellation instead.
  const resolution = params.get('resolution');
  const where = {
    clinicId: cid,
    ...NOT_DELETED,
    patient: { deletedAt: null, ...(q ? { name: { contains: q } } : {}) },
    ...(status ? { status: status as never } : {}),
    ...(resolution === 'credit-note' ? { resolutionKind: 'CREDIT_NOTE' as never } : {}),
    ...(resolution === 'void' ? { resolutionKind: 'VOID' as never } : {}),
    ...(resolution === 'pending' ? { visitCancelledAt: { not: null }, resolutionKind: null } : {}),
    ...(patientId ? { patientId } : {}),
    ...(from || to ? {
      issuedAt: {
        ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
        ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
      },
    } : {}),
  };

  const [rows, total, sums, chaseableSums] = await Promise.all([
    prisma.invoice.findMany({
      where, include: invoiceInclude,
      // «due» is the order a billing desk works in: the money that has waited longest
      // comes first, so a late invoice is at the top of the screen instead of the bottom.
      // It sorts on the date itself, never on the printed string, so 29/10 and 12/11 order
      // by time rather than by text.
      orderBy: params.get('sort') === 'due' ? [{ dueAt: 'asc' }, { issuedAt: 'desc' }]
        : params.get('sort') === 'due-desc' ? [{ dueAt: 'desc' }, { issuedAt: 'desc' }]
        : { issuedAt: 'desc' },
      skip: page.skip, take: page.take,
    }),
    prisma.invoice.count({ where }),
    // totals over the whole period, not just the page and not the filter
    // what was invoiced in the period, cancelled visits included: «إجمالي الفواتير» is a
    // record of what the clinic issued, not only of what is still owed
    prisma.invoice.aggregate({ where: periodWhere, _sum: { totalMinor: true, paidMinor: true, payerPaidMinor: true } }),
    // receivables are money for visits that happened and were not resolved away: an
    // invoice whose visit was cancelled is a decision, not a debt to chase
    prisma.invoice.aggregate({
      where: { ...periodWhere, visitCancelledAt: null },
      _sum: { totalMinor: true, paidMinor: true, payerPaidMinor: true },
    }),
  ]);

  const invoicedMinor = sums._sum.totalMinor ?? 0;
  const paidMinor = (sums._sum.paidMinor ?? 0) + (sums._sum.payerPaidMinor ?? 0);
  const chaseableInvoicedMinor = chaseableSums._sum.totalMinor ?? 0;
  const chaseablePaidMinor = (chaseableSums._sum.paidMinor ?? 0) + (chaseableSums._sum.payerPaidMinor ?? 0);

  // how much of the receivable is late, decided by the same function the rows
  // and the report call, so red can only ever mean «past due»
  // the count is every invoice in the period, the same set «إجمالي الفواتير» sums: a count
  // that dropped the cancelled ones would disagree with the total beside it
  const periodCount = await prisma.invoice.count({ where: periodWhere });

  const openRows = await prisma.invoice.findMany({
    where: { ...periodWhere, visitCancelledAt: null },
    select: { totalMinor: true, paidMinor: true, payerPaidMinor: true, dueAt: true },
  });
  const overdueMinor = openRows.reduce((sum, i) => sum + (isOverdue(i) ? outstandingOf(i) : 0), 0);

  return ok({
    ...pageEnvelope(rows.map(serializeInvoice), total, page),
    summary: {
      // the period's count, so every card on the row answers the same question
      count: periodCount,
      invoicedMinor,
      paidMinor,
      outstandingMinor: Math.max(0, chaseableInvoicedMinor - chaseablePaidMinor),
      overdueMinor,
    },
  });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.patientId)) return bad('اختر المريض');

  // A line that names a price-list service takes its description and price from
  // that service, so the clinic's price list is the source and the category of
  // the money is known rather than guessed from typed text.
  const rawLines: any[] = Array.isArray(body.lines) ? body.lines : Array.isArray(body.items) ? body.items : [];
  const serviceIds = [...new Set(rawLines.map(l => l?.serviceId).filter((id: unknown): id is string => typeof id === 'string' && id.length > 0))];
  const services = serviceIds.length
    ? await prisma.service.findMany({ where: { id: { in: serviceIds }, clinicId: cid } })
    : [];
  const serviceById = new Map(services.map(s => [s.id, s]));
  const enrichedBody = {
    ...body,
    lines: rawLines.map(line => {
      const service = line?.serviceId ? serviceById.get(line.serviceId) : null;
      if (!service) return line;
      return {
        ...line,
        description: line.description ?? line.desc ?? service.name,
        unitMinor: line.unitMinor ?? line.price ?? service.priceMinor,
      };
    }),
  };

  const parsed = parseInvoiceBody(enrichedBody);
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
  // the payer covers a share of the bill; the rest stays the patient's. The
  // split is stored with the invoice so a later change to the contract cannot
  // rewrite what was billed that day.
  let payerId: string | null = null;
  let payerShareMinor = 0;
  if (body.payerId) {
    const payer = await prisma.payer.findFirst({ where: { id: String(body.payerId), clinicId: cid, active: true } });
    if (!payer) return bad('جهة التحمل غير صالحة');
    payerId = payer.id;
    payerShareMinor = Math.round((totals.totalMinor * payer.coverageBp) / 10_000);
  }
  const patientShareMinor = totals.totalMinor - payerShareMinor;

  const clinicRow = await prisma.clinic.findUnique({
    where: { id: cid }, select: { timezone: true, paymentTermDays: true },
  });
  const clinicTz = clinicRow?.timezone || 'Africa/Cairo';
  const clinicTermDays = clinicRow?.paymentTermDays ?? 0;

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
        payerId,
        payerShareMinor,
        patientShareMinor,
        // a typed date wins; otherwise the clinic's term decides, in the
        // clinic's own calendar, so «due» is a fact rather than a blank
        dueAt: body.dueAt ? new Date(body.dueAt) : dueDateFor(new Date(), clinicTermDays, clinicTz),
        lines: {
          create: lines.map(l => ({
            description: l.description, qty: l.qty, unitMinor: l.unitMinor,
            lineTotalMinor: l.lineTotalMinor, position: l.position,
            // the service the line bills, when it named one, so the money can be
            // traced to a category later
            serviceId: serviceById.get(String((enrichedBody.lines as any[])[l.position]?.serviceId ?? ''))?.id ?? null,
          })),
        },
      },
      include: invoiceInclude,
    });
  });

  // a new invoice on a payer takes whatever of that payer's transfers is left
  if (payerId) await reallocatePayer(cid, payerId);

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
