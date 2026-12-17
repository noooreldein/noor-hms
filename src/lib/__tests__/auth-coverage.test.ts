/**
 * Every page refuses a request with no session, unless it is public on purpose.
 *
 * The middleware used to list the pages it protected by hand — '/patient' plus a
 * few — so '/patient/file' was not on the list and a patient's clinical file was
 * reachable with no session at all. A hand-picked list is the bug: the next page
 * someone adds is outside it too. This test walks the app's own routes, checks
 * that the matcher covers each one, and then asks the middleware for it with no
 * cookies and asserts a refusal.
 *
 * A route added without protection fails here, before it ships.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware, config } from '@/middleware';

const APP = resolve(process.cwd(), 'src/app');

/** Every page route the build will serve, with [param] segments as a sample value. */
function routes(dir = APP, prefix = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name.startsWith('(') && name.endsWith(')')) { out.push(...routes(full, prefix)); continue; }
      const seg = name.replace(/^\[+\.*\.*\]$/, 'x').replace(/^\[\.\.\..+\]$/, 'x').replace(/^\[.+\]$/, 'x');
      out.push(...routes(full, `${prefix}/${seg}`));
    } else if (name === 'page.tsx') {
      out.push(prefix === '' ? '/' : prefix);
    }
  }
  return out;
}

/**
 * Public on purpose, with the reason. Anything else must refuse.
 */
const PUBLIC: Record<string, string> = {
  '/': 'the landing page',
  '/login': 'staff sign-in',
  '/register': 'staff registration',
  '/patient/login': 'patient sign-in',
  '/patient/register': 'patient registration',
  '/patient/verify': 'the page that consumes a verification token',
  '/doctor/login': 'referring-doctor sign-in',
  '/patient/doctors': 'the public doctor directory a patient books from',
  '/review/x': 'a review link: the token in the URL is the credential',
};

/** Does the middleware matcher cover this path? Next supports exact entries and a ':path*' tail. */
function covered(path: string, patterns = config.matcher): boolean {
  return patterns.some(p => {
    if (p === path) return true;
    const star = p.match(/^(.*)\/:path\*$/);
    if (!star) return false;
    const base = star[1];
    return path === base || path.startsWith(`${base}/`);
  });
}

const BASE = 'http://localhost';
const ask = (path: string) => middleware(new NextRequest(`${BASE}${path}`));

describe('every page is covered by the matcher', () => {
  const all = routes();
  it('found the app routes', () => {
    expect(all.length).toBeGreaterThan(20);
  });

  it('no page sits outside the matcher', () => {
    const uncovered = all.filter(p => !covered(p));
    expect(uncovered, `add these to config.matcher in src/middleware.ts: ${uncovered.join(', ')}`).toEqual([]);
  });
});

describe('every page refuses a request with no session', () => {
  const all = routes().filter(p => !PUBLIC[p]);

  it('there is something to check', () => {
    expect(all.length).toBeGreaterThan(15);
  });

  for (const path of all) {
    it(`${path} refuses`, async () => {
      const res = await ask(path);
      expect(res, `${path} answered without a session`).toBeTruthy();
      const location = res!.headers.get('location') ?? '';
      // a refusal is a redirect to a sign-in page, or an explicit 401/402/403
      const refused = res!.status === 401 || res!.status === 402 || res!.status === 403
        || ((res!.status === 307 || res!.status === 308) && /\/(login|doctor\/login)$/.test(location));
      expect(refused, `${path} answered ${res!.status} ${location}`).toBe(true);
    });
  }
});
