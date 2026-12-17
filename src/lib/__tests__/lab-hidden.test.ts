/**
 * The lab edition's refusals carry a status.
 *
 * The clinic's patient screens used to be guarded inside each page with
 * notFound(), and some of those refusals arrived as a 404 body under an HTTP 200.
 * A client that reads the status saw success. The refusal is now the middleware's
 * job, before any page renders, and this pins both halves: the list of hidden
 * paths, and the fact that a hidden path is rewritten (which Next answers with
 * 404) rather than passed through.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import { signSessionToken } from '@/lib/auth-edge';
import { labHides, LAB_HIDDEN_PATHS } from '@/lib/lab-hidden';
import { IS_LAB } from '@/lib/edition';

process.env.AUTH_SECRET ||= 'test-secret-value-that-is-long-enough-0123456789';

const BASE = 'http://localhost';
const ask = (p: string) => middleware(new NextRequest(`${BASE}${p}`));

/** Signed in, so the request reaches the edition check rather than the sign-in redirect. */
const askSignedIn = async (p: string) => {
  const token = await signSessionToken({ userId: 'u1', clinicId: 'c1', email: 'p@b.test', role: 'PATIENT', sv: 1 });
  return middleware(new NextRequest(`${BASE}${p}`, { headers: { cookie: `noor_patient_session=${token}` } }));
};

describe('what the lab edition hides', () => {
  it('names the clinic patient screens and the review link', () => {
    for (const p of ['/patient/doctors', '/patient/appointments', '/patient/file',
      '/patient/messages', '/patient/invoices', '/patient/prescriptions', '/review']) {
      expect(LAB_HIDDEN_PATHS).toContain(p);
    }
  });

  it('covers every patient page that is not the lab\'s own', () => {
    // a clinic page added tomorrow must be listed here, or it ships to a lab
    const dir = resolve(process.cwd(), 'src/app/patient');
    const pages = readdirSync(dir)
      .filter(n => statSync(join(dir, n)).isDirectory())
      .filter(n => ['lab', 'login', 'register', 'verify'].includes(n) === false)
      .map(n => `/patient/${n}`);
    for (const p of pages) {
      expect(LAB_HIDDEN_PATHS, `${p} is a clinic page and is not hidden in the lab edition`).toContain(p);
    }
  });

  it('hides nothing in the clinic edition', () => {
    if (IS_LAB) return;
    expect(labHides('/patient/file')).toBe(false);
  });
});

describe('a hidden path is refused by the middleware, with a status', () => {
  for (const path of LAB_HIDDEN_PATHS) {
    it(`${path} is rewritten away in the lab edition`, async () => {
      const res = await askSignedIn(path);
      if (IS_LAB) {
        // a rewrite to a path with no route: Next answers 404, so the refusal has
        // a status and not only a body
        expect(res!.headers.get('x-middleware-rewrite')).toContain('/__not-in-this-edition');
        expect(res!.headers.get('x-middleware-next')).toBeNull();
      } else {
        expect(labHides(path)).toBe(false);
      }
    });
  }

  it('the lab patient home is their orders', async () => {
    const res = await askSignedIn('/patient');
    if (IS_LAB) {
      expect(res!.status).toBe(307);
      expect(res!.headers.get('location')).toContain('/patient/lab');
    } else {
      expect(res!.status).not.toBe(307);
    }
  });
});
