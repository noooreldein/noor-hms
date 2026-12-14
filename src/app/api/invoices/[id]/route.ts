import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { recomputeInvoice } from '@/lib/payments/record';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { changedFields, pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { ASSISTANT_DELETE_MESSAGE, canDelete } from '@/lib/permissions';
import { invoiceInclude, parseInvoiceBody, serializeInvoice } from '@/lib/invoices';
import { invoiceRemoval } from '@/lib/invoice-status';

/** One invoice with its lines, totals and balance. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const invoice = await prisma.invoice.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
    include: invoiceInclude,
  });
  if (!invoice) return bad('الفاتورة غير موجودة', 404);
  return ok(serializeInvoice(invoice));
}

/**
 * Edit an invoice.
 *
 * The status is never set here: it is derived from the payments (UNPAID,
 * PARTIAL, PAID), so "mark it paid" without money changing hands is impossible.
 * The money itself can only be corrected while nothing has been collected — a
 * paid invoice's total is part of a receipt the patient already holds.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const existing = await prisma.invoice.findFirst({
    where: { id: params.id, clinicId: cid, ...NOT_DELETED },
    include: { lines: true },
  });
  if (!existing) return bad('الفاتورة غير موجودة', 404);

  const body = await req.json().catch(() => ({}));
  if (body.status != null && body.status !== existing.status) {
    return bad('حالة الفاتورة بتتحدد من الدفعات — سجل دفعة بدل ما تغيّر الحالة', 409);
  }

  const data: Record<string, unknown> = {};
  if (body.dueAt !== undefined) data.dueAt = body.dueAt ? new Date(body.dueAt) : null;
  if (body.doctorId !== undefined) {
    if (body.doctorId) {
      const doctor = await prisma.doctor.findFirst({ where: { id: String(body.doctorId), clinicId: cid } });
      if (!doctor) return bad('طبيب غير صالح');
    }
    data.doctorId = body.doctorId || null;
  }

  const wantsMoneyChange = body.lines !== undefined || body.items !== undefined
    || body.taxBp !== undefined || body.discountBp !== undefined || body.discountMinor !== undefined;
  if (wantsMoneyChange) {
    if (existing.paidMinor > 0) {
      return bad('الفاتورة عليها دفعات — مينفعش تتعدل بنودها. الغِ الدفعة الأول أو اعمل فاتورة تسوية', 409);
    }
    const parsed = parseInvoiceBody(body);
    if (!parsed.ok) return bad(parsed.error);
    const { lines, totals } = parsed.value;
    if (totals.totalMinor <= 0) return bad('إجمالي الفاتورة لازم يكون أكبر من صفر');
    Object.assign(data, {
      subtotalMinor: totals.subtotalMinor,
      discountMinor: totals.discountMinor,
      discountBp: parsed.value.rules.discountBp ?? 0,
      taxMinor: totals.taxMinor,
      taxBp: parsed.value.rules.taxBp ?? 0,
      totalMinor: totals.totalMinor,
    });
    await prisma.$transaction([
      prisma.invoiceLine.deleteMany({ where: { invoiceId: existing.id } }),
      prisma.invoice.update({
        where: { id: existing.id },
        data: {
          ...data,
          lines: {
            create: lines.map(l => ({
              description: l.description, qty: l.qty, unitMinor: l.unitMinor,
              lineTotalMinor: l.lineTotalMinor, position: l.position,
            })),
          },
        },
      }),
    ]);
  } else {
    await prisma.invoice.update({ where: { id: existing.id }, data });
  }

  // A money change must leave the cached status true: raising the total on a PAID invoice without
  // this leaves the badge saying «مدفوعة» while the row's own balance says otherwise. The
  // recompute reads the payments and rewrites paidMinor and status from them, under the row lock.
  if (wantsMoneyChange) {
    await prisma.$transaction(tx => recomputeInvoice(tx, existing.id));
  }

  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: existing.id }, include: invoiceInclude,
  });

  const diff = changedFields(
    pickAuditFields('Invoice', existing as unknown as Record<string, unknown>),
    pickAuditFields('Invoice', invoice as unknown as Record<string, unknown>),
  );
  await recordAudit({
    clinicId: cid,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'Invoice',
    entityId: invoice.id,
    patientId: invoice.patientId,
    before: diff.before,
    after: diff.after,
    ...requestMeta(req),
  });

  return ok(serializeInvoice(invoice));
}

/** Soft delete: the invoice leaves the list but keeps its number and its history. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!canDelete(session.role, 'invoice')) return bad(ASSISTANT_DELETE_MESSAGE, 403);

  const existing = await prisma.invoice.findFirst({
    where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
  });
  if (!existing) return bad('الفاتورة غير موجودة', 404);
  // the verb is decided in one place, so «delete» can never quietly grow to
  // mean «void» as well once invoices are reported to the authority
  const verb = invoiceRemoval(existing);
  if (verb === 'void') {
    return bad('الفاتورة اتقدمت للضرائب — بتتلغي بقيد عكسي ورقمها بيفضل في التسلسل، مش بتتمسح', 409);
  }
  if (verb === 'none') return bad('الفاتورة عليها دفعات — الغِ الدفعات الأول', 409);

  const now = new Date();
  await prisma.invoice.update({ where: { id: params.id }, data: { deletedAt: now } });

  await recordAudit({
    clinicId: session.clinicId!,
    actor: userActor(session),
    action: 'DELETE',
    entity: 'Invoice',
    entityId: existing.id,
    patientId: existing.patientId,
    before: pickAuditFields('Invoice', existing as unknown as Record<string, unknown>),
    after: { deletedAt: now },
    ...requestMeta(req),
  });

  return ok({ done: true });
}
