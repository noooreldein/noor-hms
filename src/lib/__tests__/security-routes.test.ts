/**
 * The three refusals that keep a public route from being an open door.
 *
 * These are tested by calling the handlers, not by reading them: a route that
 * looks guarded and returns 200 is the failure mode worth catching.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { attachmentHeaders } from '../attachments/serve';
import { cronAuthorised, sameSecret } from '../cron-auth';

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

describe('the reminder job secret', () => {
  it('accepts only the exact bearer token', () => {
    expect(cronAuthorised('Bearer s3cret-value-32-chars-long-000', 's3cret-value-32-chars-long-000')).toBe(true);
    expect(cronAuthorised('Bearer s3cret-value-32-chars-long-001', 's3cret-value-32-chars-long-000')).toBe(false);
    expect(cronAuthorised('s3cret-value-32-chars-long-000', 's3cret-value-32-chars-long-000')).toBe(false);
    expect(cronAuthorised(null, 's3cret-value-32-chars-long-000')).toBe(false);
  });

  it('refuses when no secret is configured, rather than accepting anything', () => {
    expect(cronAuthorised('Bearer ', undefined)).toBe(false);
    expect(cronAuthorised('Bearer anything', '')).toBe(false);
  });

  it('compares in constant time and survives different lengths', () => {
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abc', 'abcd')).toBe(false);
    expect(sameSecret('', 'x')).toBe(false);
    expect(sameSecret('ünïcode', 'ünïcode')).toBe(true);
  });

  it('the route answers 503 with no secret and 401 with a wrong one', async () => {
    const { GET } = await import('@/app/api/cron/reminders/route');
    delete process.env.CRON_SECRET;
    const noSecret = await GET(new NextRequest('http://localhost/api/cron/reminders'));
    expect(noSecret.status).toBe(503);

    process.env.CRON_SECRET = 'the-real-secret-value-0123456789';
    const wrong = await GET(new NextRequest('http://localhost/api/cron/reminders', {
      headers: { authorization: 'Bearer the-real-secret-value-0123456788' },
    }));
    expect(wrong.status).toBe(401);
  });
});

describe('the WhatsApp inbound webhook', () => {
  it('refuses to read a body it cannot verify', async () => {
    const { POST } = await import('@/app/api/whatsapp/webhook/route');
    delete process.env.WA_META_APP_SECRET;
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { metadata: { phone_number_id: 'PNID-X' }, messages: [{ id: 'wamid.1', from: '201000000000', type: 'text', text: { body: 'مرحبا' } }] } }] }],
    });
    const res = await POST(new NextRequest('http://localhost/api/whatsapp/webhook', { method: 'POST', body }));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain('received');
  });

  it('still rejects a body whose signature does not match', async () => {
    const { POST } = await import('@/app/api/whatsapp/webhook/route');
    process.env.WA_META_APP_SECRET = 'app-secret';
    const res = await POST(new NextRequest('http://localhost/api/whatsapp/webhook', {
      method: 'POST',
      body: JSON.stringify({ entry: [] }),
      headers: { 'x-hub-signature-256': 'sha256=deadbeef' },
    }));
    expect(res.status).toBe(401);
  });
});

describe('serving a medical attachment', () => {
  it('renders images and PDFs inline, with nosniff', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp', 'application/pdf']) {
      const h = attachmentHeaders(type, 'تحليل.png');
      expect(h['Content-Disposition'].startsWith('inline')).toBe(true);
      expect(h['Content-Type']).toBe(type);
      expect(h['X-Content-Type-Options']).toBe('nosniff');
    }
  });

  it('sandboxes a PDF, so a script inside one cannot reach this origin', () => {
    const h = attachmentHeaders('application/pdf', 'تقرير.pdf');
    expect(h['Content-Security-Policy']).toContain('sandbox');
  });

  it('downloads anything else instead of rendering it', () => {
    for (const type of ['text/html', 'image/svg+xml', 'application/javascript', '']) {
      const h = attachmentHeaders(type, 'x');
      expect(h['Content-Disposition'].startsWith('attachment')).toBe(true);
      expect(h['Content-Type']).toBe('application/octet-stream');
      expect(h['X-Content-Type-Options']).toBe('nosniff');
    }
  });

  it('ignores a type with parameters and mixed case', () => {
    const h = attachmentHeaders('IMAGE/PNG; charset=binary', 'x');
    expect(h['Content-Disposition'].startsWith('inline')).toBe(true);
    expect(h['Content-Type']).toBe('image/png');
  });
});
