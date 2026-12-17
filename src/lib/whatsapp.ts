
/**
 * WhatsApp notifications.
 *
 * Sending goes through a provider (src/lib/whatsapp/provider.ts): the clinic's
 * own number linked with Baileys, the Meta Cloud API, or — when the clinic has
 * chosen neither — a dry run that records exactly what would have been sent.
 * Every send lands in the outbox either way, with the provider's id or its
 * error, so "did the patient get it?" is answerable from the database.
 */
import { prisma } from './db';
import { buildQueue, queuePositionOf } from './queue';
import { isEgyptianMobile } from './phone';
import { providerFor, type OutboundWhatsApp, type TemplateRef } from './whatsapp/provider';

/**
 * True when this clinic's messages are only being recorded.
 *
 * It follows the clinic's own choice, not the deployment: a clinic that linked
 * its own number is not in demo mode just because there is no Meta token.
 */
export const WA_DEMO_MODE = (clinic?: { waProvider?: string | null } | null): boolean => {
  if (clinic?.waProvider === 'BAILEYS') return false;
  if (clinic?.waProvider === 'META') return !process.env.WA_META_TOKEN;
  return true;
};

export const toE164 = (phone: string): string => {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('00')) return '+' + digits.slice(2);
  if (digits.startsWith('0')) return '+2' + digits; // Egypt default
  if (digits.startsWith('20')) return '+' + digits;
  if (digits.length === 10) return '+2' + digits;
  return '+' + digits;
};

export const isValidEgyptianPhone = (phone: string): boolean => isEgyptianMobile(phone);

export interface SendResult {
  status: 'SENT' | 'DRY_RUN' | 'FAILED';
  demo: boolean;
  provider: string;
  providerMessageId?: string;
  error?: string;
}

/** Send (or dry-run) a WhatsApp message, always recorded in the outbox. */
export async function sendWhatsApp(
  clinicId: string,
  to: string,
  kind: 'BOOKING' | 'QUEUE' | 'REVIEW_LINK' | 'TEST' | 'PAIRING' | 'REMINDER',
  body: string,
  ref?: string,
  template?: TemplateRef,
): Promise<SendResult> {
  const toPhone = toE164(to);

  const clinic = await prisma.clinic.findUnique({
    where: { id: clinicId },
    select: { id: true, waProvider: true, waPhoneNumberId: true, waPhone: true },
  });
  const provider = providerFor(clinic ?? {});

  const message: OutboundWhatsApp = { to: toPhone, kind, body, ref, template };
  const outcome = await provider.send(message);

  await prisma.whatsAppLog.create({
    data: {
      clinicId,
      toPhone,
      fromPhone: clinic?.waPhone ?? null,
      kind,
      body,
      status: outcome.status,
      provider: outcome.provider,
      providerMessageId: outcome.providerMessageId ?? null,
      templateName: template?.name ?? null,
      templateLang: template?.language ?? null,
      error: outcome.error ?? null,
      ...(ref && { ref }),
    },
  });

  return {
    status: outcome.status,
    demo: outcome.status === 'DRY_RUN',
    provider: outcome.provider,
    providerMessageId: outcome.providerMessageId,
    error: outcome.error,
  };
}

/** Is this clinic's WhatsApp connected (notifications will actually go out)? */
export async function waConnected(clinicId: string): Promise<boolean> {
  const clinic = await prisma.clinic.findUnique({
    where: { id: clinicId }, select: { waConnectedAt: true },
  });
  return !!clinic?.waConnectedAt;
}

/** Queue position for a scheduled appointment (patients ahead, same doctor, same day). */
export async function queueAhead(appointment: { doctorId: string; date: Date; id: string }) {
  // the queue is attendance-based: only patients who actually checked in hold a
  // place, so a no-show never pushes anyone's alert forward
  const day = await prisma.appointment.findMany({
    where: {
      doctorId: appointment.doctorId,
      status: 'SCHEDULED',
      deletedAt: null,
      checkedInAt: { not: null },
      date: {
        gte: new Date(new Date(appointment.date).setHours(0, 0, 0, 0)),
        lte: new Date(new Date(appointment.date).setHours(23, 59, 59, 999)),
      },
    },
    include: { patient: { select: { id: true, name: true } } },
    orderBy: [{ date: 'asc' }, { id: 'asc' }],
  });
  const queue = buildQueue(day.map(a => ({
    id: a.id, patientId: a.patientId, patientName: a.patient.name, doctorId: a.doctorId,
    date: a.date, status: a.status, checkedInAt: a.checkedInAt, isWalkIn: a.isWalkIn,
    queueRank: a.queueRank, queueMovedBy: a.queueMovedBy, queueMoveReason: a.queueMoveReason,
  })));
  const position = queuePositionOf(queue, appointment.id);
  return { ahead: position === null ? null : position - 1, position };
}
