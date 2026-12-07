import { createHash, randomInt } from 'crypto';
import { prisma } from './db';
import { buildQueue, queuePositionOf } from './queue';

/**
 * WhatsApp notification engine.
 * Provider-agnostic: plug any gateway via env (WA_GATEWAY_URL + WA_GATEWAY_TOKEN),
 * e.g. Meta WhatsApp Cloud API proxy, ultramsg, or your own bot's HTTP endpoint.
 * Without a gateway the system runs in DEMO mode: messages are generated, logged
 * in the outbox, and pairing codes are shown in the admin UI — so the full flow
 * is demonstrable before the buyer plugs a real sender.
 */

export const WA_DEMO_MODE = () => !process.env.WA_GATEWAY_URL;

export const toE164 = (phone: string): string => {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('00')) return '+' + digits.slice(2);
  if (digits.startsWith('0')) return '+2' + digits; // Egypt default
  if (digits.startsWith('20')) return '+' + digits;
  if (digits.length === 10) return '+2' + digits;
  return '+' + digits;
};

export const isValidEgyptianPhone = (phone: string): boolean =>
  /^(\+?20)?01[0125]\d{8}$/.test(phone.replace(/[^\d+]/g, ''));

export const generatePairingCode = (): string =>
  String(randomInt(100000, 999999));

export const hashPairingCode = (code: string): string =>
  createHash('sha256').update(code).digest('hex');

export interface SendResult { status: 'SENT' | 'LOGGED'; demo: boolean; error?: string }

/** Send (or demo-log) a WhatsApp message, always recorded in the outbox. */
export async function sendWhatsApp(
  clinicId: string,
  to: string,
  kind: 'BOOKING' | 'QUEUE' | 'REVIEW_LINK' | 'TEST' | 'PAIRING',
  body: string,
  ref?: string,
): Promise<SendResult> {
  const toPhone = toE164(to);
  const demo = WA_DEMO_MODE();

  let status: 'SENT' | 'LOGGED' = 'LOGGED';
  let error: string | undefined;

  if (!demo) {
    try {
      const res = await fetch(process.env.WA_GATEWAY_URL!, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.WA_GATEWAY_TOKEN && { Authorization: `Bearer ${process.env.WA_GATEWAY_TOKEN}` }),
        },
        body: JSON.stringify({ to: toPhone, message: body }),
      });
      status = res.ok ? 'SENT' : 'LOGGED';
      if (!res.ok) error = `gateway ${res.status}`;
    } catch (e: any) {
      status = 'LOGGED';
      error = e.message;
    }
  }

  await prisma.whatsAppLog.create({
    data: { clinicId, toPhone, kind, body, status, ...(ref && { ref }) },
  });

  return { status, demo, error };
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
    orderBy: { date: 'asc' },
  });
  const queue = buildQueue(day.map(a => ({
    id: a.id, patientId: a.patientId, patientName: a.patient.name, doctorId: a.doctorId,
    date: a.date, status: a.status, checkedInAt: a.checkedInAt, isWalkIn: a.isWalkIn,
  })));
  const position = queuePositionOf(queue, appointment.id);
  return { ahead: position === null ? null : position - 1, position };
}
