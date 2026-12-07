/**
 * Outbound email, behind a one-method interface so a real provider can be
 * dropped in without touching the verification flow.
 *
 * Today there are two implementations:
 *   - ConsoleEmailSender (default): logs the message, including the
 *     verification link, to the server log. Nothing leaves the box.
 *   - WebhookEmailSender: POSTs {to, subject, text} to EMAIL_WEBHOOK_URL with
 *     an optional bearer token. Point it at any transactional mail API proxy.
 *
 * To add a provider, implement EmailSender and return it from getEmailSender().
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailSender {
  readonly name: string;
  send(message: EmailMessage): Promise<void>;
}

export class ConsoleEmailSender implements EmailSender {
  readonly name = 'console';
  async send(message: EmailMessage): Promise<void> {
    console.info(
      `[email:console] to=${message.to} subject=${message.subject}\n${message.text}\n` +
        '[email:console] no email provider configured — set EMAIL_WEBHOOK_URL to deliver this for real',
    );
  }
}

export class WebhookEmailSender implements EmailSender {
  readonly name = 'webhook';
  constructor(private readonly url: string, private readonly token?: string) {}
  async send(message: EmailMessage): Promise<void> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      body: JSON.stringify(message),
    });
    if (!res.ok) throw new Error(`email provider responded ${res.status}`);
  }
}

export function emailConfigured(): boolean {
  return !!process.env.EMAIL_WEBHOOK_URL;
}

export function getEmailSender(): EmailSender {
  const url = process.env.EMAIL_WEBHOOK_URL;
  if (url) return new WebhookEmailSender(url, process.env.EMAIL_WEBHOOK_TOKEN);
  return new ConsoleEmailSender();
}
