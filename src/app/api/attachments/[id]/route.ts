import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { requirePatient } from '@/lib/patient-auth';

/** Serve an attachment binary — to the clinic or the owning patient only. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const att = await prisma.medicalAttachment.findUnique({
    where: { id: params.id }, include: { patient: true },
  });
  if (!att) return NextResponse.json({ error: 'غير موجود' }, { status: 404 });

  const clinic = (await requireSession()).session ?? null;
  const patient = (await requirePatient()).session ?? null;

  const clinicAllowed = clinic && att.patient.clinicId === clinic.clinicId;
  const patientAllowed = patient && att.patient.patientUserId === patient.userId;
  if (!clinicAllowed && !patientAllowed) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 403 });
  }

  const buf = Buffer.from(att.data, 'base64');
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': att.mimeType,
      'Content-Disposition': `inline; filename="${encodeURIComponent(att.name)}"`,
    },
  });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const att = await prisma.medicalAttachment.findUnique({
    where: { id: params.id }, include: { patient: true },
  });
  if (!att || att.patient.clinicId !== session.clinicId) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 403 });
  }
  await prisma.medicalAttachment.delete({ where: { id: params.id } });
  return NextResponse.json({ done: true });
}
