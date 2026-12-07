import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { required } from '@/lib/validation';
import { nextInvoiceNumber } from '@/lib/invoice-number';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const invoices = await prisma.invoice.findMany({
    where: { clinicId: session.clinicId!, ...NOT_DELETED, patient: { deletedAt: null } },
    include: { patient: true }, orderBy: { issuedAt: 'desc' }, take: 200,
  });
  return ok(invoices.map(i => ({
    id: i.id, number: i.number, items: i.items, total: i.total,
    status: i.status, issuedAt: i.issuedAt, dueAt: i.dueAt,
    patient: i.patient.name,
  })));
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.patientId)) return bad('اختر المريض');
  if (!Array.isArray(body.items) || !body.items.length) return bad('أضف بنداً واحداً على الأقل');

  const patient = await prisma.patient.findFirst({
    where: { id: body.patientId, clinicId: cid, ...NOT_DELETED },
  });
  if (!patient) return bad('مريض غير صالح');

  const total = (body.items as { qty: number; price: number }[])
    .reduce((s, i) => s + i.qty * i.price, 0);

  // the number is reserved from a per-clinic counter inside the same
  // transaction, so a delete can never free a number for reuse
  const invoice = await prisma.$transaction(async tx => {
    const number = await nextInvoiceNumber(tx, cid);
    return tx.invoice.create({
      data: {
        clinicId: cid, patientId: body.patientId, number,
        items: body.items, total,
        status: body.status === 'PAID' ? 'PAID' : 'UNPAID',
        dueAt: body.dueAt ? new Date(body.dueAt) : null,
      },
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

  return ok(invoice);
}
