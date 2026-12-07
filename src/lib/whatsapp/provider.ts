/**
 * Who actually sends a WhatsApp message.
 *
 * The rest of the app talks to this interface and never to Meta. That keeps the
 * decision reversible: with no credentials the dry-run provider records exactly
 * what would have gone out, and switching to the real sender is one env var plus
 * a number id per clinic, with no screen or call site changing.
 */
import { createHash } from 'crypto';

export interface TemplateRef {
  /** Approved template name, e.g. `appointment_reminder_24h`. */
  name: string;
  /** BCP-47 language code the template was approved in, e.g. `ar`. */
  language: string;
  /** Body parameters in order; the template decides where they land. */
  params: string[];
}

export interface OutboundWhatsApp {
  /** E.164, e.g. +201012345678. */
  to: string;
  /** BOOKING | QUEUE | REVIEW_LINK | TEST | PAIRING | REMINDER — for the log. */
  kind: string;
  /** The text a person would read. Always stored, even when a template is sent. */
  body: string;
  /**
   * Set when the conversation is outside the 24-hour window: Meta then only
   * accepts a pre-approved template, so the text above is for our own record.
   */
  template?: TemplateRef;
  /** Dedupe key for automated sends. */
  ref?: string;
}

export type SendStatus = 'SENT' | 'DRY_RUN' | 'FAILED';

export interface SendOutcome {
  status: SendStatus;
  provider: string;
  providerMessageId?: string;
  error?: string;
}

export interface WhatsAppProvider {
  readonly name: string;
  send(message: OutboundWhatsApp): Promise<SendOutcome>;
}

/**
 * Records the message and reports it as a dry run. This is the default, so a
 * fresh install can demonstrate the whole flow without a Meta account, and no
 * clinic ever believes a message went out when it did not.
 */
export class DryRunProvider implements WhatsAppProvider {
  readonly name = 'dry-run';
  async send(message: OutboundWhatsApp): Promise<SendOutcome> {
    const id = createHash('sha256')
      .update(`${message.to}|${message.kind}|${message.ref ?? ''}|${message.body}`)
      .digest('hex')
      .slice(0, 24);
    return { status: 'DRY_RUN', provider: this.name, providerMessageId: `dry-${id}` };
  }
}

export interface MetaConfig {
  token: string;
  graphVersion: string;
  /** The Meta app secret, used to verify inbound webhook signatures. */
  appSecret?: string;
}

export function metaConfig(env: NodeJS.ProcessEnv = process.env): MetaConfig | null {
  const token = env.WA_META_TOKEN?.trim();
  if (!token) return null;
  return {
    token,
    graphVersion: env.WA_META_GRAPH_VERSION?.trim() || 'v21.0',
    appSecret: env.WA_META_APP_SECRET?.trim() || undefined,
  };
}

/** Meta WhatsApp Cloud API. One phone number id per clinic, one platform token. */
export class MetaCloudProvider implements WhatsAppProvider {
  readonly name = 'meta-cloud';
  constructor(private readonly phoneNumberId: string, private readonly config: MetaConfig) {}

  async send(message: OutboundWhatsApp): Promise<SendOutcome> {
    const payload = message.template
      ? {
          messaging_product: 'whatsapp',
          to: message.to.replace('+', ''),
          type: 'template',
          template: {
            name: message.template.name,
            language: { code: message.template.language },
            components: message.template.params.length
              ? [{ type: 'body', parameters: message.template.params.map(text => ({ type: 'text', text })) }]
              : undefined,
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: message.to.replace('+', ''),
          type: 'text',
          text: { preview_url: false, body: message.body },
        };

    try {
      const res = await fetch(
        `https://graph.facebook.com/${this.config.graphVersion}/${this.phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.config.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        },
      );
      const json: any = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          status: 'FAILED',
          provider: this.name,
          error: json?.error?.message ? `${res.status}: ${json.error.message}` : `http ${res.status}`,
        };
      }
      return { status: 'SENT', provider: this.name, providerMessageId: json?.messages?.[0]?.id };
    } catch (e: any) {
      return { status: 'FAILED', provider: this.name, error: e?.message ?? 'network error' };
    }
  }
}

/**
 * The provider this clinic sends with.
 *
 * A clinic needs its own phone number id: the inbound webhook names the number,
 * not the clinic, so a shared id could not tell two clinics apart.
 */
export function providerFor(
  clinic: { waPhoneNumberId?: string | null },
  env: NodeJS.ProcessEnv = process.env,
): WhatsAppProvider {
  const config = metaConfig(env);
  if (config && clinic.waPhoneNumberId) return new MetaCloudProvider(clinic.waPhoneNumberId, config);
  return new DryRunProvider();
}
