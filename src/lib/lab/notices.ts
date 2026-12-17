/**
 * Messages that leave the building, and the person who let them out.
 *
 * The rule this file enforces: nothing is sent by the system. A notice is prepared, a
 * named person reads it, and their approval is stored together with the exact text they
 * read. Editing the body afterwards does not touch `approvedBody`, so a later edit
 * cannot ride out on an earlier approval; sending requires an approval that matches the
 * text being sent.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { prisma } from '../db';

export type NoticeStatus = 'DRAFT' | 'APPROVED' | 'SENT' | 'CANCELLED';

export interface PrepareInput {
  clinicId: string;
  patientId: string;
  /** Who this is addressed to and where, copied now: an approval covers the address too. */
  recipientKind?: 'PATIENT' | 'DOCTOR';
  recipientName?: string | null;
  recipientAddress?: string | null;
  /** The printed report this notice carries, and its hash. */
  filePath?: string | null;
  orderId?: string | null;
  resultId?: string | null;
  kind?: 'RESULT_READY' | 'VISIT_REMINDER' | 'OTHER';
  channel?: 'WHATSAPP' | 'PORTAL' | 'PRINT';
  body: string;
  preparedById: string;
}

/**
 * The outbound text: one fixed sentence, the same for every patient.
 *
 * No patient name, no test name, no values — a name on an outgoing message tells whoever
 * reads it that this person had that test, and a sentence with slots in it is a template
 * rendered at send time, which is exactly what the hash gate exists to prevent. The report
 * number and the lab's name are enough for someone to collect a report in person.
 */
export const RESULT_READY_TEXT =
  'تقرير التحاليل جاهز للاستلام من المعمل في مواعيد العمل. برجاء إحضار إيصال الطلب أو رقم التقرير.';

/** The lab may add its own name and nothing else. */
export function resultReadyText(input: { labName?: string | null } = {}): string {
  return input.labName ? `${RESULT_READY_TEXT} — ${input.labName}` : RESULT_READY_TEXT;
}

export async function prepareNotice(input: PrepareInput) {
  if (!input.body.trim()) throw new Error('الرسالة فاضية');
  return prisma.labNotice.create({
    data: {
      clinicId: input.clinicId,
      patientId: input.patientId,
      orderId: input.orderId ?? null,
      resultId: input.resultId ?? null,
      kind: input.kind ?? 'RESULT_READY',
      channel: input.channel ?? 'WHATSAPP',
      body: input.body,
      preparedById: input.preparedById,
      recipientKind: input.recipientKind ?? 'PATIENT',
      recipientName: input.recipientName ?? null,
      recipientAddress: input.recipientAddress ?? null,
      filePath: input.filePath ?? null,
      ...(input.filePath ? await fileFacts(input.filePath) : {}),
    },
  });
}

/** The bytes and their hash, read once when the file is attached. */
async function fileFacts(path: string): Promise<{ fileHash: string; fileBytes: number }> {
  const bytes = await readFile(path);
  return { fileHash: createHash('sha256').update(bytes).digest('hex'), fileBytes: bytes.length };
}

export type NoticeResult =
  | { ok: true; notice: { id: string; status: string } }
  | { ok: false; reason: 'NOT_FOUND' | 'BAD_STATE' | 'EMPTY' | 'BODY_CHANGED' | 'FILE_CHANGED' | 'RECIPIENT_CHANGED' | 'SAME_PERSON' | 'NO_FILE' };

/**
 * A person takes responsibility for the words. `canApprove` is the caller's permission,
 * decided by the route from the session; the policy of who may approve is the lab's,
 * not this function's.
 */
export async function approveNotice(
  clinicId: string,
  noticeId: string,
  actor: { id: string; canApprove: boolean },
  now: Date = new Date(),
): Promise<NoticeResult> {
  const notice = await prisma.labNotice.findFirst({ where: { id: noticeId, clinicId } });
  if (!notice) return { ok: false, reason: 'NOT_FOUND' };
  if (!actor.canApprove) return { ok: false, reason: 'SAME_PERSON' };
  if (notice.status !== 'DRAFT') return { ok: false, reason: 'BAD_STATE' };
  if (!notice.body.trim()) return { ok: false, reason: 'EMPTY' };
  // a result-ready notice is the printed report; approving one with nothing attached
  // would approve a message with no document behind it
  if (notice.kind === 'RESULT_READY' && !notice.filePath) return { ok: false, reason: 'NO_FILE' };

  // The approver's name goes on the words and on the file: the hash is taken from the
  // file as it is now, which is the file they were shown.
  const updated = await prisma.labNotice.update({
    where: { id: notice.id },
    data: {
      status: 'APPROVED', approvedById: actor.id, approvedAt: now,
      approvedBody: notice.body,
      approvedHash: notice.filePath ? (await fileFacts(notice.filePath)).fileHash : null,
      approvedRecipient: notice.recipientAddress,
      approvedChannel: notice.channel,
    },
  });
  return { ok: true, notice: { id: updated.id, status: updated.status } };
}

/** Editing before approval is allowed; the body is what will be approved next. */
export async function editNotice(clinicId: string, noticeId: string, body: string) {
  const notice = await prisma.labNotice.findFirst({ where: { id: noticeId, clinicId } });
  if (!notice) return { ok: false as const, reason: 'NOT_FOUND' as const };
  if (notice.status !== 'DRAFT') return { ok: false as const, reason: 'BAD_STATE' as const };
  if (!body.trim()) return { ok: false as const, reason: 'EMPTY' as const };
  const updated = await prisma.labNotice.update({ where: { id: notice.id }, data: { body } });
  return { ok: true as const, notice: updated };
}

/**
 * Attach the printed report to a notice.
 *
 * The file is the system's own report, rendered by the same pipeline the lab prints with;
 * this records the bytes and their hash. Attaching after approval is refused, because the
 * approval was given for what was there.
 */
export async function attachFile(clinicId: string, noticeId: string, filePath: string) {
  const notice = await prisma.labNotice.findFirst({ where: { id: noticeId, clinicId } });
  if (!notice) return { ok: false as const, reason: 'NOT_FOUND' as const };
  if (notice.status !== 'DRAFT') return { ok: false as const, reason: 'BAD_STATE' as const };
  const facts = await fileFacts(filePath);
  const updated = await prisma.labNotice.update({
    where: { id: notice.id },
    data: { filePath, fileHash: facts.fileHash, fileBytes: facts.fileBytes },
  });
  return { ok: true as const, notice: updated };
}

export async function cancelNotice(clinicId: string, noticeId: string, actorId: string, now: Date = new Date()) {
  const notice = await prisma.labNotice.findFirst({ where: { id: noticeId, clinicId } });
  if (!notice) return { ok: false as const, reason: 'NOT_FOUND' as const };
  if (notice.status === 'SENT' || notice.status === 'CANCELLED') return { ok: false as const, reason: 'BAD_STATE' as const };
  const updated = await prisma.labNotice.update({
    where: { id: notice.id },
    data: { status: 'CANCELLED', cancelledById: actorId, cancelledAt: now },
  });
  return { ok: true as const, notice: updated };
}

/**
 * Recording that an approved message went out. Refused unless the text still matches what
 * was approved — an approval covers the words the approver read, not whatever they became.
 */
export async function markSent(clinicId: string, noticeId: string, actorId: string, now: Date = new Date()): Promise<NoticeResult> {
  const notice = await prisma.labNotice.findFirst({ where: { id: noticeId, clinicId } });
  if (!notice) return { ok: false, reason: 'NOT_FOUND' };
  if (notice.status !== 'APPROVED') return { ok: false, reason: 'BAD_STATE' };
  if (notice.approvedBody == null || notice.approvedBody !== notice.body) return { ok: false, reason: 'BODY_CHANGED' };

  // Where it is going is part of what was approved. A report that cannot be tampered with
  // but can be addressed to the wrong patient looks correct at every step, so a number that
  // moved since approval sends the notice back.
  // Only a notice that is addressed to somewhere can be misaddressed: a portal or printed
  // notice carries no number, and there is nothing to compare.
  if (notice.recipientAddress != null) {
    const currentAddress = await currentRecipientAddress(notice.clinicId, notice.patientId, notice.recipientKind);
    if ((notice.approvedRecipient ?? null) !== (currentAddress ?? null)) return { ok: false, reason: 'RECIPIENT_CHANGED' };
  }
  if (notice.approvedChannel && notice.approvedChannel !== notice.channel) return { ok: false, reason: 'RECIPIENT_CHANGED' };
  // and the file must still be the file that was approved, byte for byte
  if (notice.filePath) {
    const current = await fileFacts(notice.filePath);
    if (!notice.approvedHash || current.fileHash !== notice.approvedHash) return { ok: false, reason: 'FILE_CHANGED' };
  }

  const updated = await prisma.labNotice.update({
    where: { id: notice.id },
    data: { status: 'SENT', sentById: actorId, sentAt: now },
  });
  return { ok: true, notice: { id: updated.id, status: updated.status } };
}

/** The address the notice would actually be sent to, read now rather than remembered. */
async function currentRecipientAddress(clinicId: string, patientId: string, kind: string): Promise<string | null> {
  if (kind === 'DOCTOR') return null; // a doctor's notice is addressed by id, not by number
  const patient = await prisma.patient.findFirst({ where: { id: patientId, clinicId }, select: { phone: true } });
  return patient?.phone ?? null;
}

/**
 * Attaching the report.
 *
 * Refuses a report whose order belongs to a different patient than the notice: the mismatch
 * is caught here, by the system, rather than by a person noticing it later.
 */
export async function attachReport(clinicId: string, noticeId: string, filePath: string, orderId: string) {
  // The renderer writes one file per notice and this refuses anything else, so a report
  // rendered for one patient cannot be attached to another patient's notice by hand.
  const expected = `notice-${noticeId}.pdf`;
  if (!filePath.endsWith(`/${expected}`) && filePath !== expected) {
    return { ok: false as const, reason: 'WRONG_FILE' as const };
  }
  const notice = await prisma.labNotice.findFirst({ where: { id: noticeId, clinicId } });
  if (!notice) return { ok: false as const, reason: 'NOT_FOUND' as const };
  if (notice.status !== 'DRAFT') return { ok: false as const, reason: 'BAD_STATE' as const };

  const order = await prisma.labOrder.findFirst({ where: { id: orderId, clinicId, deletedAt: null }, select: { patientId: true } });
  if (!order) return { ok: false as const, reason: 'ORDER_NOT_FOUND' as const };
  if (order.patientId !== notice.patientId) return { ok: false as const, reason: 'PATIENT_MISMATCH' as const };

  const attached = await attachFile(clinicId, noticeId, filePath);
  return attached;
}

/** The queue a person works through: drafts waiting for a name. */
export async function pendingNotices(clinicId: string) {
  return prisma.labNotice.findMany({
    where: { clinicId, status: 'DRAFT' },
    orderBy: [{ preparedAt: 'asc' }, { id: 'asc' }],
    take: 200,
  });
}
