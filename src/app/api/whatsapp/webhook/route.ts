/**
 * What patients send to a clinic's WhatsApp number.
 *
 * The webhook names the receiving number, not the clinic, so the number id is
 * what decides which clinic a message belongs to — that is why
 * Clinic.waPhoneNumberId is unique. Inside that clinic the sender's phone picks
 * the patient, and the provider's message id makes the delivery idempotent:
 * Meta retries, and a retry must not become a second message in the inbox.
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { toE164 } from '@/lib/whatsapp';
import { phoneKey, validSignature } from '@/lib/whatsapp/inbound';

export const dynamic = 'force-dynamic';

/** Meta's subscription handshake. */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge') ?? '';
  const expected = process.env.WA_META_VERIFY_TOKEN;
  if (mode === 'subscribe' && expected && token === expected) {
    return new NextResponse(challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
  }
  return new NextResponse('forbidden', { status: 403 });
}

interface MetaMessage {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
}

function bodyOf(message: MetaMessage): string {
  return (
    message.text?.body ??
    message.button?.text ??
    message.interactive?.button_reply?.title ??
    message.interactive?.list_reply?.title ??
    `[${message.type ?? 'رسالة'}]`
  );
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const appSecret = process.env.WA_META_APP_SECRET;
  if (appSecret && !validSignature(raw, req.headers.get('x-hub-signature-256'), appSecret)) {
    return NextResponse.json({ error: 'bad signature' }, { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ received: true });
  }

  let stored = 0;
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!phoneNumberId) continue;

      const clinic = await prisma.clinic.findFirst({
        where: { waPhoneNumberId: String(phoneNumberId) },
        select: { id: true },
      });
      if (!clinic) continue;

      for (const message of (value?.messages ?? []) as MetaMessage[]) {
        if (!message.id || !message.from) continue;
        const from = toE164(message.from);
        const key = phoneKey(from);

        // the patient is whoever in this clinic owns that number
        const patients = await prisma.patient.findMany({
          where: { clinicId: clinic.id, deletedAt: null },
          select: { id: true, phone: true },
        });
        const match = patients.find(p => phoneKey(p.phone) === key);

        await prisma.whatsAppInbound.upsert({
          where: { providerMessageId: message.id },
          create: {
            providerMessageId: message.id,
            clinicId: clinic.id,
            fromPhone: from,
            patientId: match?.id ?? null,
            body: bodyOf(message),
          },
          update: {}, // a retry must not overwrite the first delivery
        });
        stored += 1;
      }
    }
  }

  return NextResponse.json({ received: true, stored });
}
