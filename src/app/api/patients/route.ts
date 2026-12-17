import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, readPage, pageEnvelope } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { buildPatientWrite, patientSearchConditions } from '@/lib/patient-search';

/**
 * Patient list and search.
 *
 * The search box compares against the folded columns (nameNorm, phoneNorm) and
 * the normalized national ID, so أ/ا، ة/ه، ى/ي, tashkeel, extra spaces,
 * Arabic-Indic digits and phone separators all find the same patient. The
 * indexes behind those columns are created in the stage-3 migration.
 */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const q = req.nextUrl.searchParams.get('q')?.trim() ?? '';
  const deleted = req.nextUrl.searchParams.get('deleted') === '1';
  const conditions = patientSearchConditions(q);

  const page = readPage(req);
  const where = {
    clinicId: session.clinicId!,
    ...(deleted ? { deletedAt: { not: null } } : NOT_DELETED),
    ...(conditions.length ? { OR: conditions } : {}),
  };
  const [patients, total] = await Promise.all([
    prisma.patient.findMany({
      where,
      orderBy: deleted ? { deletedAt: 'desc' } : { createdAt: 'desc' },
      skip: page.skip, take: page.take,
    }),
    prisma.patient.count({ where }),
  ]);
  return ok(pageEnvelope(patients, total, page));
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body) return bad('بيانات المريض مطلوبة');

  const write = buildPatientWrite(body);
  if (!write.ok) return bad(write.error);

  const nationalId = write.data.nationalId as string | null | undefined;
  if (nationalId) {
    const clash = await prisma.patient.findFirst({
      where: { clinicId: cid, nationalId, ...NOT_DELETED },
      select: { id: true, name: true },
    });
    if (clash) return bad(`الرقم القومي مسجل بالفعل للمريض: ${clash.name}`);
  }

  // the file number is the lab's own sequence, assigned once, inside the same transaction that
  // creates the patient: a patient without a file number cannot be quoted over the phone
  const { nextFileNo } = await import('@/lib/patient-file-no');
  const patient = await prisma.$transaction(async tx => {
    const fileNo = await nextFileNo(cid, tx);
    return tx.patient.create({
      data: { ...(write.data as Record<string, unknown>), clinicId: cid, fileNo } as never,
    });
  });

  await recordAudit({
    clinicId: cid,
    actor: userActor(session),
    action: 'CREATE',
    entity: 'Patient',
    entityId: patient.id,
    patientId: patient.id,
    after: {
      ...pickAuditFields('Patient', patient as unknown as Record<string, unknown>),
      // the number itself is patient data; the flag is what an auditor needs
      ...(write.checksumOk === undefined ? {} : { nationalIdChecksumOk: write.checksumOk }),
    },
    ...requestMeta(req),
  });

  // the patient row plus what the caller should know about it; existing
  // consumers read the row fields straight off the response
  return ok({ ...patient, warnings: write.warnings });
}
