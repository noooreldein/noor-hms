/**
 * Audit trail for patient data.
 *
 * Every create/update/delete/restore/export of a patient record, prescription,
 * invoice, appointment or attachment writes one row: who did it, what, when,
 * and the before/after of the fields that matter. Rows are never updated or
 * deleted by application code, and they carry no foreign keys, so deleting a
 * patient cannot erase its own history.
 */
import { prisma } from './db';

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'EXPORT' | 'LINK';
export type AuditEntity =
  | 'Patient' | 'Prescription' | 'Invoice' | 'Payment' | 'Appointment' | 'MedicalAttachment'
  | 'VisitNote' | 'Vital' | 'Dispense'
  // the laboratory: a critical alert being acknowledged is a clinical act and
  // belongs in the trail with the rest of them
  | 'LabAlert' | 'LabResult' | 'LabOrder' | 'Specimen'
  // a lab bill and its receipts: money in a lab is the same kind of record as money in a clinic
  | 'LabInvoice' | 'LabPayment'
  // an outbound message is a record like any other: who approved it and when
  | 'LabNotice';

/**
 * The fields worth keeping per entity. Deliberately excludes secrets and file
 * bytes: `MedicalAttachment.data` holds a whole lab report as base64 and has
 * no business being copied into every audit row.
 */
export const AUDIT_FIELDS: Record<AuditEntity, string[]> = {
  LabAlert: ['resultId', 'flag', 'acknowledgedById', 'acknowledgedAt', 'acknowledgedChannel', 'acknowledgedNote'],
  LabNotice: ['status', 'body', 'approvedById', 'approvedAt', 'approvedBody', 'sentById', 'sentAt'],
  LabResult: ['status', 'valueNumeric', 'valueText', 'flag', 'authorisedById', 'authorisedAt', 'releasedAt'],
  LabOrder: ['status', 'priority', 'totalMinor', 'releasedAt'],
  LabInvoice: ['number', 'totalMinor', 'patientShareMinor', 'payerShareMinor', 'payerName', 'status', 'settledAt', 'voidedAt'],
  LabPayment: ['invoiceId', 'receiptNo', 'amountMinor', 'method', 'receivedAt', 'receivedByName', 'note'],
  Specimen: ['barcode', 'status', 'rejectionReason'],
  Patient: ['name', 'phone', 'email', 'gender', 'birthDate', 'address', 'notes', 'patientUserId', 'deletedAt'],
  Prescription: ['patientId', 'doctorId', 'diagnosis', 'medications', 'notes', 'deletedAt'],
  Invoice: [
    'patientId', 'doctorId', 'number', 'subtotalMinor', 'discountMinor', 'taxMinor',
    'totalMinor', 'paidMinor', 'status', 'dueAt', 'deletedAt',
    'visitCancelledAt', 'resolutionKind', 'resolvedAt', 'resolutionNote',
  ],
  Payment: [
    'invoiceId', 'patientId', 'doctorId', 'receiptNumber', 'method', 'amountMinor',
    'tenderedMinor', 'changeMinor', 'reference', 'note', 'provider', 'receivedAt',
    'voidedAt', 'voidReason',
  ],
  Appointment: ['patientId', 'doctorId', 'date', 'status', 'reason', 'notes', 'deletedAt'],
  MedicalAttachment: ['patientId', 'kind', 'name', 'mimeType', 'notes', 'deletedAt'],
  VisitNote: [
    'patientId', 'doctorId', 'appointmentId', 'complaint', 'examination', 'diagnoses', 'plan',
    'followUpAt', 'prescriptionId', 'copiedFromId', 'deletedAt',
  ],
  Vital: ['patientId', 'type', 'value', 'value2', 'unit', 'measuredAt', 'inRange', 'flags', 'deletedAt'],
  Dispense: ['patientId', 'prescriptionId', 'doctorId', 'totalMinor', 'voidedAt'],
};

/** Keep only the auditable fields that are present on the row. */
export function pickAuditFields(entity: AuditEntity, row: Record<string, unknown> | null | undefined) {
  if (!row) return null;
  const out: Record<string, unknown> = {};
  for (const field of AUDIT_FIELDS[entity]) {
    if (field in row) out[field] = row[field] ?? null;
  }
  return out;
}

/** Only the fields that actually changed, so the log stays readable. */
export function changedFields(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): { before: Record<string, unknown> | null; after: Record<string, unknown> | null } {
  if (!before || !after) return { before, after };
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = JSON.stringify(before[key] ?? null);
    const b = JSON.stringify(after[key] ?? null);
    if (a !== b) {
      changedBefore[key] = before[key] ?? null;
      changedAfter[key] = after[key] ?? null;
    }
  }
  return { before: changedBefore, after: changedAfter };
}

export interface AuditActor {
  type: 'USER' | 'PATIENT' | 'SYSTEM';
  id?: string | null;
  name?: string | null;
}

export interface AuditEntry {
  clinicId: string;
  actor: AuditActor;
  action: AuditAction;
  entity: AuditEntity;
  entityId: string;
  patientId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
}

/**
 * Write one audit row. A failure here must not abort clinical work, but it is
 * never swallowed silently: it is logged loudly for the operator.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        clinicId: entry.clinicId,
        actorType: entry.actor.type,
        actorId: entry.actor.id ?? null,
        actorName: entry.actor.name ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        patientId: entry.patientId ?? null,
        before: entry.before === undefined ? undefined : (entry.before as never),
        after: entry.after === undefined ? undefined : (entry.after as never),
        ip: entry.ip ?? null,
        userAgent: entry.userAgent ?? null,
      },
    });
  } catch (error) {
    console.error('[audit] failed to write audit row', {
      entity: entry.entity, entityId: entry.entityId, action: entry.action, error,
    });
  }
}

/** Actor for a clinic session. */
export function userActor(session: { userId: string; email: string }): AuditActor {
  return { type: 'USER', id: session.userId, name: session.email };
}

/** Actor for a patient session. */
export function patientActor(session: { userId: string; email: string }): AuditActor {
  return { type: 'PATIENT', id: session.userId, name: session.email };
}

export function requestMeta(req: Request): { ip: string | null; userAgent: string | null } {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || null;
  return { ip, userAgent: req.headers.get('user-agent') };
}
