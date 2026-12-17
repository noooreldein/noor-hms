import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { sendWhatsApp, waConnected } from '@/lib/whatsapp';
import { requirePatient } from '@/lib/patient-auth';
import { bad, ok, readPage, pageEnvelope } from '@/lib/api';
import { required } from '@/lib/validation';
import { decidePatientLink } from '@/lib/patient-link';
import { NOT_DELETED } from '@/lib/soft-delete';
import { patientActor, pickAuditFields, recordAudit, requestMeta } from '@/lib/audit';
import { fmtDate } from '@/lib/format';
import { checkSlot, getClinicTimezone } from '@/lib/scheduling-service';
import { DEFAULT_TIMEZONE, formatInZone } from '@/lib/time';
import { fmtDateLong, fmtTimeLatin, doctorName } from '@/lib/format';
import {
  SLOT_TAKEN_MESSAGE, SLOT_UNAVAILABLE_MESSAGE, SLOTS_NOT_CONFIGURED_MESSAGE, isOverlapViolation,
} from '@/lib/appointment-conflict';

/** My appointments across every clinic I ever visited. */
export async function GET(req: NextRequest) {
  const { session, error } = await requirePatient();
  if (error) return error;

  const patients = await prisma.patient.findMany({
    where: { patientUserId: session.userId, ...NOT_DELETED }, select: { id: true, clinicId: true },
  });
  const ids = patients.map(p => p.id);

  const page = readPage(req);
  const where = { patientId: { in: ids }, ...NOT_DELETED };
  const [appointments, timezone, total] = await Promise.all([
    prisma.appointment.findMany({
      where,
      include: { doctor: { select: { name: true, specialty: true } }, clinic: { select: { name: true } } },
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      skip: page.skip, take: page.take,
    }),
    // a patient can hold records at more than one clinic; the list is rendered
    // in the timezone of the clinic they are looking at
    patients[0] ? getClinicTimezone(patients[0].clinicId) : Promise.resolve(DEFAULT_TIMEZONE),
    prisma.appointment.count({ where }),
  ]);

  return ok(pageEnvelope(appointments.map(a => ({
    id: a.id, date: a.date, endsAt: a.endsAt, status: a.status, reason: a.reason,
    doctorId: a.doctorId,
    dateLabel: `${fmtDate(a.date, timezone)} · ${formatInZone(a.date, timezone, { timeStyle: 'short' })}`,
    checkedInAt: a.checkedInAt,
    doctor: a.doctor.name, specialty: a.doctor.specialty, clinic: a.clinic.name,
  })), total, page));
}

/**
 * Patient books a doctor found in public discovery.
 * Creates (or links) the Patient record inside that clinic, books the
 * appointment and opens a chat thread with the doctor — all in one transaction.
 *
 * Attaching to an existing clinic record is gated: only a verified account may
 * do it, and never onto a record another account already owns.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await requirePatient();
  if (error) return error;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.doctorId) || !required(body.date)) {
    return bad('اختر الطبيب والموعد');
  }

  const doctor = await prisma.doctor.findUnique({ where: { id: body.doctorId }, include: { clinic: true } });
  if (!doctor) return bad('الطبيب غير موجود', 404);

  const me = await prisma.patientUser.findUnique({ where: { id: session.userId } });
  if (!me) return bad('الحساب غير موجود', 401);

  // the patient picks a real slot; anything else is refused before we write
  const start = new Date(body.date);
  if (Number.isNaN(start.getTime())) return bad('تاريخ غير صالح');
  const slot = await checkSlot({
    clinicId: doctor.clinicId, doctorId: doctor.id, start, serviceId: body.serviceId ?? null,
  });
  if (!slot.ok) {
    if (slot.reason === 'not-configured') return bad(SLOTS_NOT_CONFIGURED_MESSAGE, 409);
    if (slot.reason === 'not-a-slot') {
      return Response.json({ error: SLOT_UNAVAILABLE_MESSAGE, availableSlots: slot.slots }, { status: 409 });
    }
    return bad('الطبيب غير موجود', 404);
  }

  let linked = false;
  let verificationRequired = false;

  let result;
  try {
    result = await prisma.$transaction(async tx => {
    // link or create my patient record inside this clinic
    let patient = await tx.patient.findFirst({
      where: { clinicId: doctor.clinicId, patientUserId: me.id, ...NOT_DELETED },
    });

    if (!patient) {
      const candidate = await tx.patient.findFirst({
        where: {
          clinicId: doctor.clinicId, ...NOT_DELETED,
          email: { equals: me.email, mode: 'insensitive' },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const decision = decidePatientLink(
        { id: me.id, email: me.email, emailVerifiedAt: me.emailVerifiedAt },
        candidate ? { id: candidate.id, patientUserId: candidate.patientUserId, email: candidate.email } : null,
      );

      if (decision.kind === 'bind' && candidate) {
        patient = await tx.patient.update({
          where: { id: candidate.id }, data: { patientUserId: me.id },
        });
        linked = true;
      } else {
        verificationRequired = decision.kind === 'create' && decision.reason === 'unverified';
        const { nextFileNo } = await import('@/lib/patient-file-no');
        patient = await tx.patient.create({
          data: {
            clinicId: doctor.clinicId, patientUserId: me.id,
            name: me.name, phone: me.phone, email: me.email,
            gender: me.gender, birthDate: me.birthDate,
            fileNo: await nextFileNo(doctor.clinicId, tx),
          },
        });
      }
    }

    const appointment = await tx.appointment.create({
      data: {
        clinicId: doctor.clinicId, patientId: patient.id, doctorId: doctor.id,
        date: slot.start, endsAt: slot.end,
        serviceId: body.serviceId || null,
        reason: body.reason || null,
        notes: `حجز أونلاين من ${me.name} (${me.phone})`,
      },
    });

    const thread = await tx.chatThread.upsert({
      where: { clinicId_doctorId_patientUserId: {
        clinicId: doctor.clinicId, doctorId: doctor.id, patientUserId: me.id,
      }},
      create: { clinicId: doctor.clinicId, doctorId: doctor.id, patientUserId: me.id },
      update: {},
    });

      return { appointment, thread, patient };
    });
  } catch (error) {
    // someone took the slot between the check and the insert
    if (isOverlapViolation(error)) return bad(SLOT_TAKEN_MESSAGE, 409);
    throw error;
  }

  // audit trail: the booking, and the record link when one happened
  const meta = requestMeta(req);
  const actor = patientActor({ userId: me.id, email: me.email });
  if (linked) {
    await recordAudit({
      clinicId: doctor.clinicId, actor, action: 'LINK', entity: 'Patient',
      entityId: result.patient.id, patientId: result.patient.id,
      after: { patientUserId: me.id, email: me.email },
      ...meta,
    });
  }
  await recordAudit({
    clinicId: doctor.clinicId, actor, action: 'CREATE', entity: 'Appointment',
    entityId: result.appointment.id, patientId: result.patient.id,
    after: pickAuditFields('Appointment', result.appointment as unknown as Record<string, unknown>),
    ...meta,
  });

  // auto WhatsApp: booking confirmation to the patient
  if (await waConnected(doctor.clinicId)) {
    await sendWhatsApp(doctor.clinicId, me.phone, 'BOOKING',
      `تم تأكيد حجزك مع ${doctorName(doctor.name)} 🩺
` +
      `الموعد: ${fmtDateLong(result.appointment.date, doctor.clinic.timezone ?? undefined)} الساعة ${fmtTimeLatin(result.appointment.date, doctor.clinic.timezone ?? undefined)}
` +
      `رقمك المبدئي في الطابور سيظهر في بوابة المريض — وهيوصلك تنبيه قبل دورك.`);
  }

  return ok({
    id: result.appointment.id,
    threadId: result.thread.id,
    linkedExistingRecord: linked,
    verificationRequired,
  });
}
