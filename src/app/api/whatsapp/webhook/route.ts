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
import { validSignature } from '@/lib/whatsapp/inbound';
import { recordInbound } from '@/lib/whatsapp/inbound-store';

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
  // Without the secret there is no way to prove the body came from Meta, and an
  // unproven body chooses the clinic by the phone_number_id inside it. An open
  // door that writes into a patient's inbox is worse than a closed one, so this
  // refuses rather than trusts — the same rule the cron route follows.
  if (!appSecret) {
    return NextResponse.json({ error: 'WA_META_APP_SECRET غير مضبوط — الوارد متوقف' }, { status: 503 });
  }
  if (!validSignature(raw, req.headers.get('x-hub-signature-256'), appSecret)) {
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
        await recordInbound({
          clinicId: clinic.id,
          providerMessageId: message.id,
          fromPhone: toE164(message.from),
          body: bodyOf(message),
        });
        stored += 1;
      }
    }
  }

  return NextResponse.json({ received: true, stored });
}
