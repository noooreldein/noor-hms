/**
 * The patient's file number.
 *
 * A lab says this number out loud on the phone and writes it on every paper that leaves the
 * building, so it has to be the lab's own sequence: per clinic, starting at 1, assigned in creation
 * order, never reused. It is not a database id and must never look like one — an id fragment
 * collides, cannot be searched reliably, and changes if the id scheme ever changes.
 */
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';

type Tx = Prisma.TransactionClient | typeof prisma;

/** The next number for a clinic. The unique index on (clinicId, fileNo) is the arbiter. */
export async function nextFileNo(clinicId: string, tx: Tx = prisma): Promise<number> {
  const last = await tx.patient.findFirst({
    where: { clinicId, fileNo: { not: null } },
    orderBy: { fileNo: 'desc' },
    select: { fileNo: true },
  });
  return (last?.fileNo ?? 0) + 1;
}

/** Assigning to a patient that was created without one (registration, imports, old rows). */
export async function assignFileNo(clinicId: string, patientId: string): Promise<number> {
  return prisma.$transaction(async tx => {
    const patient = await tx.patient.findUnique({ where: { id: patientId }, select: { fileNo: true, clinicId: true } });
    if (!patient || patient.clinicId !== clinicId) throw new Error('المريض غير موجود');
    if (patient.fileNo != null) return patient.fileNo;
    const no = await nextFileNo(clinicId, tx);
    await tx.patient.update({ where: { id: patientId }, data: { fileNo: no } });
    return no;
  });
}

/** A file number as it is printed and said: plain digits, no padding games. */
export function formatFileNo(fileNo: number | null | undefined): string {
  return fileNo == null ? '—' : String(fileNo);
}
