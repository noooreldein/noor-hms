import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, readPage, pageEnvelope } from '@/lib/api';
import { required } from '@/lib/validation';
import { startOfDay, endOfDay } from '@/lib/dates';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { fmtDate } from '@/lib/format';
import { getClinicTimezone, checkSlot } from '@/lib/scheduling-service';
import { formatInZone } from '@/lib/time';
import {
  SLOT_TAKEN_MESSAGE, SLOT_UNAVAILABLE_MESSAGE, SLOTS_NOT_CONFIGURED_MESSAGE, isOverlapViolation,
} from '@/lib/appointment-conflict';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const status = req.nextUrl.searchParams.get('status');
  const day = req.nextUrl.searchParams.get('day');

  const where: any = { clinicId: cid, ...NOT_DELETED, patient: { deletedAt: null } };
  if (status) where.status = status;
  if (day) where.date = { gte: startOfDay(new Date(day)), lte: endOfDay(new Date(day)) };

  const page = readPage(req);
  const [timezone, appointments, total] = await Promise.all([
    getClinicTimezone(cid),
    prisma.appointment.findMany({
      where, include: { patient: true, doctor: true, invoice: { select: { id: true, number: true, status: true, totalMinor: true } } },
      // Chronological, with a stable second key. `desc` was nobody's decision:
      // it put tomorrow above the next patient and 6pm above 5pm.
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
      skip: page.skip, take: page.take,
    }),
    prisma.appointment.count({ where }),
  ]);
  return ok(pageEnvelope(appointments.map(a => ({
    id: a.id, date: a.date, endsAt: a.endsAt,
    // pre-rendered in the clinic timezone so the UI never guesses
    dateLabel: `${fmtDate(a.date, timezone)} · ${formatInZone(a.date, timezone, { timeStyle: 'short' })}`,
    timeLabel: formatInZone(a.date, timezone, { timeStyle: 'short' }),
    timezone,
    status: a.status, reason: a.reason,
    patientId: a.patientId, patient: a.patient.name,
    doctorId: a.doctorId, doctor: a.doctor.name,
    isWalkIn: a.isWalkIn, checkedInAt: a.checkedInAt,
    // whether this visit has been billed yet: the day list shows the ones that
    // are finished but still owe money
    invoiced: !!a.invoice, invoiceId: a.invoice?.id ?? null,
    invoiceNumber: a.invoice?.number ?? null, invoiceStatus: a.invoice?.status ?? null,
    invoiceTotalMinor: a.invoice?.totalMinor ?? null,
  })), total, page));
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.patientId) || !required(body.doctorId) || !required(body.date)) {
    return bad('المريض والطبيب والتاريخ مطلوبون');
  }

  const start = new Date(body.date);
  if (Number.isNaN(start.getTime())) return bad('تاريخ غير صالح');

  // ownership of referenced records
  const [p, d] = await Promise.all([
    prisma.patient.findFirst({ where: { id: body.patientId, clinicId: cid, ...NOT_DELETED } }),
    prisma.doctor.findFirst({ where: { id: body.doctorId, clinicId: cid } }),
  ]);
  if (!p || !d) return bad('مريض أو طبيب غير صالح');

  // the slot has to be one the doctor actually works
  const slot = await checkSlot({ clinicId: cid, doctorId: d.id, start, serviceId: body.serviceId ?? null });
  if (!slot.ok) {
    if (slot.reason === 'not-configured') return bad(SLOTS_NOT_CONFIGURED_MESSAGE, 409);
    if (slot.reason === 'not-a-slot') {
      return Response.json(
        { error: SLOT_UNAVAILABLE_MESSAGE, availableSlots: slot.slots },
        { status: 409 },
      );
    }
    return bad('الطبيب غير موجود', 404);
  }

  try {
    const appointment = await prisma.appointment.create({
      data: {
        clinicId: cid, patientId: p.id, doctorId: d.id,
        date: slot.start, endsAt: slot.end,
        serviceId: body.serviceId || null,
        reason: body.reason || null, notes: body.notes || null,
      },
    });

    await recordAudit({
      clinicId: cid,
      actor: userActor(session),
      action: 'CREATE',
      entity: 'Appointment',
      entityId: appointment.id,
      patientId: appointment.patientId,
      after: pickAuditFields('Appointment', appointment as unknown as Record<string, unknown>),
      ...requestMeta(req),
    });

    return ok(appointment);
  } catch (error) {
    // the exclusion constraint is the final word on double booking
    if (isOverlapViolation(error)) return bad(SLOT_TAKEN_MESSAGE, 409);
    throw error;
  }
}
