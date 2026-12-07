/**
 * Soft delete for patient records.
 *
 * Deleting a patient hides the record and everything attached to it instead of
 * destroying it: the patient row, appointments, prescriptions, invoices and
 * attachments are all stamped with the same `deletedAt`, which is what makes a
 * precise restore possible later. Nothing in the UI ever shows those rows
 * unless the operator asks for deleted records.
 */
import type { Prisma } from '@prisma/client';

/** Use in every read query that must not surface deleted rows. */
export const NOT_DELETED = { deletedAt: null } as const;

export interface SoftDeleteResult {
  deletedAt: Date;
  counts: { appointments: number; prescriptions: number; invoices: number; attachments: number };
}

/** Stamp the patient and its related rows with one timestamp. */
export async function softDeletePatient(
  tx: Prisma.TransactionClient,
  patientId: string,
  actorId: string,
  now: Date = new Date(),
): Promise<SoftDeleteResult> {
  await tx.patient.update({
    where: { id: patientId },
    data: { deletedAt: now, deletedBy: actorId },
  });

  const [appointments, prescriptions, invoices, attachments] = await Promise.all([
    tx.appointment.updateMany({ where: { patientId, deletedAt: null }, data: { deletedAt: now } }),
    tx.prescription.updateMany({ where: { patientId, deletedAt: null }, data: { deletedAt: now } }),
    tx.invoice.updateMany({ where: { patientId, deletedAt: null }, data: { deletedAt: now } }),
    tx.medicalAttachment.updateMany({ where: { patientId, deletedAt: null }, data: { deletedAt: now } }),
  ]);

  return {
    deletedAt: now,
    counts: {
      appointments: appointments.count,
      prescriptions: prescriptions.count,
      invoices: invoices.count,
      attachments: attachments.count,
    },
  };
}

/** Bring back a patient and exactly the rows removed with it. */
export async function restorePatient(
  tx: Prisma.TransactionClient,
  patient: { id: string; deletedAt: Date | null },
): Promise<SoftDeleteResult> {
  const deletedAt = patient.deletedAt ?? new Date();
  const where = { patientId: patient.id, deletedAt };

  await tx.patient.update({
    where: { id: patient.id },
    data: { deletedAt: null, deletedBy: null },
  });

  const [appointments, prescriptions, invoices, attachments] = await Promise.all([
    tx.appointment.updateMany({ where, data: { deletedAt: null } }),
    tx.prescription.updateMany({ where, data: { deletedAt: null } }),
    tx.invoice.updateMany({ where, data: { deletedAt: null } }),
    tx.medicalAttachment.updateMany({ where, data: { deletedAt: null } }),
  ]);

  return {
    deletedAt,
    counts: {
      appointments: appointments.count,
      prescriptions: prescriptions.count,
      invoices: invoices.count,
      attachments: attachments.count,
    },
  };
}
