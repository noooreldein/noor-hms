import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { sendWhatsApp, waConnected } from '@/lib/whatsapp';
import { requirePatient } from '@/lib/patient-auth';
import { bad, ok } from '@/lib/api';
import { required } from '@/lib/validation';

/** My appointments across every clinic I ever visited. */
export async function GET() {
  const { session, error } = await requirePatient();
  if (error) return error;

  const patients = await prisma.patient.findMany({
    where: { patientUserId: session.userId }, select: { id: true },
  });
  const ids = patients.map(p => p.id);

  const appointments = await prisma.appointment.findMany({
    where: { patientId: { in: ids } },
    include: { doctor: { select: { name: true, specialty: true } }, clinic: { select: { name: true } } },
    orderBy: { date: 'desc' },
  });

  return ok(appointments.map(a => ({
    id: a.id, date: a.date, status: a.status, reason: a.reason,
    doctor: a.doctor.name, specialty: a.doctor.specialty, clinic: a.clinic.name,
  })));
}

/**
 * Patient books a doctor found in public discovery.
 * Creates (or links) the Patient record inside that clinic, books the
 * appointment and opens a chat thread with the doctor — all in one transaction.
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

  const result = await prisma.$transaction(async tx => {
    // link or create my patient record inside this clinic
    let patient = await tx.patient.findFirst({
      where: { clinicId: doctor.clinicId, patientUserId: me.id },
    });
    if (!patient) {
      patient = await tx.patient.findFirst({
        where: { clinicId: doctor.clinicId, email: me.email },
      });
      if (patient) {
        patient = await tx.patient.update({
          where: { id: patient.id }, data: { patientUserId: me.id },
        });
      } else {
        patient = await tx.patient.create({
          data: {
            clinicId: doctor.clinicId, patientUserId: me.id,
            name: me.name, phone: me.phone, email: me.email,
            gender: me.gender, birthDate: me.birthDate,
          },
        });
      }
    }

    const appointment = await tx.appointment.create({
      data: {
        clinicId: doctor.clinicId, patientId: patient.id, doctorId: doctor.id,
        date: new Date(body.date), reason: body.reason || null,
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

    return { appointment, thread };
  });

  // auto WhatsApp: booking confirmation to the patient
  if (await waConnected(doctor.clinicId)) {
    await sendWhatsApp(doctor.clinicId, me.phone, 'BOOKING',
      `تم تأكيد حجزك مع د. ${doctor.name} 🩺
` +
      `الموعد: ${new Date(result.appointment.date).toLocaleString('ar-EG', { dateStyle: 'full', timeStyle: 'short' })}
` +
      `رقمك المبدئي في الطابور سيظهر في بوابة المريض — وهيوصلك تنبيه قبل دورك.`);
  }

  return ok({ id: result.appointment.id, threadId: result.thread.id });
}
