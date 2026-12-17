import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { invoiceInclude } from '@/lib/invoices';
import { nextInvoiceNumber } from '@/lib/invoice-number';
import { invoiceTotals } from '@/lib/money-units';

/**
 * Raise the invoice for a visit.
 *
 * Reception used to build every invoice by hand from the billing screen, which
 * is where a finished visit quietly goes unbilled. The visit already knows the
 * patient, the doctor and the service, and the service already carries the
 * price the clinic maintains, so the money is raised from those rather than
 * retyped: the same visit always bills the same amount, whoever is at the desk.
 *
 * One invoice per appointment, enforced by a unique column as well as by the
 * check below, so a double click cannot bill a visit twice.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;

  const appointment = await prisma.appointment.findFirst({
    where: { id: params.id, clinicId: cid, ...NOT_DELETED },
    include: { doctor: true, service: true },
  });
  if (!appointment) return bad('الموعد غير موجود', 404);
  if (appointment.status === 'CANCELLED' || appointment.status === 'NO_SHOW') {
    return bad('الموعد ملغي أو لم يحضر المريض — لا توجد زيارة تُحاسب', 409);
  }

  const existing = await prisma.invoice.findFirst({
    where: { clinicId: cid, appointmentId: appointment.id, ...NOT_DELETED },
    select: { number: true },
  });
  if (existing) return bad(`الزيارة دي متنزلة عليها فاتورة ${existing.number} بالفعل`, 409);

  // the price comes from the price list, never from a number typed at the desk
  const unitMinor = appointment.service?.priceMinor ?? appointment.doctor.feeMinor ?? 0;
  if (unitMinor <= 0) return bad('لا يوجد سعر للخدمة — حدده في قائمة الخدمات أولاً', 409);

  const description = appointment.service?.name
    ? `${appointment.service.name} — ${appointment.doctor.name}`
    : `كشف — ${appointment.doctor.name}`;
  const totals = invoiceTotals([{ unitMinor, qty: 1 }]);

  try {
    const invoice = await prisma.$transaction(async tx => {
      const number = await nextInvoiceNumber(tx, cid);
      return tx.invoice.create({
        data: {
          clinicId: cid,
          patientId: appointment.patientId,
          doctorId: appointment.doctorId,
          appointmentId: appointment.id,
          number,
          subtotalMinor: totals.subtotalMinor,
          discountMinor: totals.discountMinor,
          taxMinor: totals.taxMinor,
          totalMinor: totals.totalMinor,
          paidMinor: 0,
          status: 'UNPAID',
          lines: {
            create: [{
              description,
              qty: 1,
              unitMinor,
              lineTotalMinor: unitMinor,
              position: 0,
            }],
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

    return ok({ invoice });
  } catch (error: any) {
    // the unique column is the last word on billing a visit twice
    if (error?.code === 'P2002') return bad('الزيارة دي متنزلة عليها فاتورة بالفعل', 409);
    throw error;
  }
}
