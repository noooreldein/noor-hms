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
import { labHides, LAB_HIDDEN_PATHS, LAB_PATIENT_PAGES, LAB_HIDDEN_REASONS } from '@/lib/lab-hidden';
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

  it('every patient page is either the lab\'s own or hidden with a reason', () => {
    // a clinic page added tomorrow must be listed here, or it ships to a lab — and the
    // only way to make this pass is to name the page and say why, never to delete a line
    const dir = resolve(process.cwd(), 'src/app/patient');
    const pages = readdirSync(dir)
      .filter(n => statSync(join(dir, n)).isDirectory())
      .filter(n => ['login', 'register', 'verify'].includes(n) === false)
      .map(n => `/patient/${n}`);
    const labOwn = LAB_PATIENT_PAGES.map(e => e.path);
    for (const p of pages) {
      if (p === '/patient/lab') continue; // the lab's own root; its pages are listed below
      // a page listed by its own path counts, and so does a directory that owns pages under it —
      // «/patient/assistant» is a leaf, «/patient/lab» is a root
      const known = LAB_HIDDEN_PATHS.includes(p) || labOwn.includes(p) || labOwn.some(o => o.startsWith(`${p}/`));
      expect(known, `${p} is neither served by the lab edition nor hidden: add it to LAB_PATIENT_PAGES or HIDDEN with a reason`).toBe(true);
    }
    for (const e of LAB_PATIENT_PAGES) {
      expect(e.why.length, `${e.path} needs a reason`).toBeGreaterThan(10);
    }
    for (const [path, why] of Object.entries(LAB_HIDDEN_REASONS)) {
      expect(why.length, `${path} needs a reason`).toBeGreaterThan(10);
    }
  });

  it('serves the lab\'s own invoice page', () => {
    expect(LAB_PATIENT_PAGES.map(e => e.path)).toContain('/patient/lab/invoices');
    expect(LAB_HIDDEN_PATHS).not.toContain('/patient/lab/invoices');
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
