/**
 * One door for messages that arrive from a patient, whichever provider carried
 * them: the Meta webhook and the Baileys socket both land here.
 *
 * Two rules make it safe to call twice for the same message: the provider's
 * message id is the dedupe key, and a message is never rewritten after it was
 * stored (a retry is the same message, not a newer one).
 */
import { prisma } from '../db';
import { phoneKey } from './inbound';

export interface InboundInput {
  clinicId: string;
  providerMessageId: string;
  fromPhone: string;
  body: string;
}

export async function recordInbound(input: InboundInput): Promise<{ stored: boolean; id: string }> {
  const key = phoneKey(input.fromPhone);
  const patients = await prisma.patient.findMany({
    where: { clinicId: input.clinicId, deletedAt: null },
    select: { id: true, phone: true },
  });
  const match = patients.find(p => phoneKey(p.phone) === key);

  const row = await prisma.whatsAppInbound.upsert({
    where: { providerMessageId: input.providerMessageId },
    create: {
      providerMessageId: input.providerMessageId,
      clinicId: input.clinicId,
      fromPhone: input.fromPhone,
      patientId: match?.id ?? null,
      body: input.body,
    },
    update: {}, // a retry must not overwrite the first delivery
  });

  return { stored: true, id: row.id };
}
