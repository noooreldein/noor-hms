/**
 * What a technician gets when they scan or type a barcode.
 *
 * One round trip: the specimen, the order, the patient and every line with its
 * result, so the entry screen opens on the sample instead of on a search box.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const barcode = (req.nextUrl.searchParams.get('barcode') ?? '').trim().toUpperCase();
  if (!barcode) return bad('مطلوب باركود');

  const specimen = await prisma.specimen.findFirst({
    where: { barcode, clinicId: session.clinicId! },
    include: {
      order: {
        include: {
          patient: { select: { id: true, name: true, gender: true, birthDate: true } },
          lines: {
            include: {
              test: { select: { id: true, nameAr: true, section: true, specimenType: true, container: true, turnaroundHours: true } },
              result: true,
            },
          },
        },
      },
    },
  });
  if (!specimen) return bad('مفيش عينة بالباركود ده', 404);

  return ok({
    specimen: { id: specimen.id, barcode: specimen.barcode, type: specimen.specimenType, container: specimen.container, status: specimen.status },
    order: { id: specimen.order.id, status: specimen.order.status, priority: specimen.order.priority, orderedAt: specimen.order.orderedAt },
    patient: specimen.order.patient,
    lines: specimen.order.lines
      .filter(line => line.test.specimenType === specimen.specimenType && (line.test.container ?? null) === (specimen.container ?? null))
      .map(line => ({
        orderLineId: line.id,
        test: line.test,
        status: line.status,
        result: line.result
          ? {
              id: line.result.id, status: line.result.status, valueNumeric: line.result.valueNumeric,
              valueText: line.result.valueText, unit: line.result.unit, flag: line.result.flag,
              rangeLow: line.result.rangeLow, rangeHigh: line.result.rangeHigh,
            }
          : null,
      })),
  });
}
