/**
 * Plan limits are enforced on the server, so these tests hold the server to it:
 * the cap has to come out of a signed payload, and a client that edits the
 * payload in the browser must get nothing.
 *
 * The fixture is a real payload the live license service signed for a
 * madar-hms / hms-clinic license (3 users, 300 invoices a month).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fixture from './fixtures/hms-clinic-license.json';

const incoming = { license: null as string | null, sig: null as string | null };
vi.mock('next/headers', () => ({
  headers: () => {
    const h = new Headers();
    if (incoming.license) h.set('x-madar-license', incoming.license);
    if (incoming.sig) h.set('x-madar-license-sig', incoming.sig);
    return h;
  },
}));

const { verifyLicense, licenseActive, decodeLicense } = await import('../license-edge');
const { seatLimit, invoiceLimit, invoiceQuotaError } = await import('../license');

const b64url = (s: string) => s.replace(/-/g, '+').replace(/_/g, '/');
const bytesToB64url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

beforeEach(() => {
  incoming.license = null;
  incoming.sig = null;
});

describe('the signed payload is the only source of the plan limits', () => {
  it('accepts the payload the license service signed', async () => {
    const lic = await verifyLicense(fixture.payload, fixture.sig);
    expect(lic?.plan.id).toBe('hms-clinic');
    expect(lic?.plan.limits.seats).toBe(3);
    expect(lic?.plan.limits.invoices).toBe(300);
  });

  it('rejects a payload whose limits were edited, even with the real signature', async () => {
    const json = JSON.parse(atob(b64url(fixture.payload)));
    json.plan.limits.seats = 999;
    json.plan.limits.invoices = null;
    const forged = bytesToB64url(new TextEncoder().encode(JSON.stringify(json)));
    expect(await verifyLicense(forged, fixture.sig)).toBeNull();
  });

  it('rejects a payload with no signature at all', async () => {
    expect(await verifyLicense(fixture.payload, null)).toBeNull();
    expect(await verifyLicense(fixture.payload, '')).toBeNull();
  });

  it('rejects an expired license', async () => {
    const lic = decodeLicense(fixture.payload)!;
    expect(licenseActive(lic)).toBe(true);
    expect(licenseActive({ ...lic, expires_on: '2020-01-01' })).toBe(false);
  });
});

describe('what the API routes see', () => {
  it('reads the caps from the verified header', () => {
    incoming.license = fixture.payload;
    incoming.sig = fixture.sig;
    expect(seatLimit()).toBe(3);
    expect(invoiceLimit()).toBe(300);
  });

  it('refuses the invoice that goes over the cap, and allows the last one under it', () => {
    incoming.license = fixture.payload;
    incoming.sig = fixture.sig;
    expect(invoiceQuotaError(299)).toBeNull();
    const message = invoiceQuotaError(300);
    expect(message).toContain('300');
    expect(message).toContain('فاتورة');
  });

  it('a dead license leaves no seats and no invoices', () => {
    const json = JSON.parse(atob(b64url(fixture.payload)));
    json.expires_on = '2020-01-01';
    incoming.license = bytesToB64url(new TextEncoder().encode(JSON.stringify(json)));
    incoming.sig = fixture.sig; // the signature no longer matches, and the date is past
    expect(seatLimit()).toBe(0);
    expect(invoiceLimit()).toBe(0);
    expect(invoiceQuotaError(0)).toContain('فاتورة');
  });

  it('a copy with no license header at all stays open (local dev)', () => {
    expect(seatLimit()).toBeNull();
    expect(invoiceLimit()).toBeNull();
    expect(invoiceQuotaError(10_000)).toBeNull();
  });
});
