/**
 * Environment validation.
 *
 * The session secret is the only thing standing between a stolen cookie and a
 * full clinic account, so it is mandatory: there is no fallback value anywhere
 * in the codebase. `assertServerEnv()` runs once at server start (see
 * `src/instrumentation.ts`) so a misconfigured deployment fails immediately
 * instead of silently signing sessions with a guessable string.
 */

export const MIN_AUTH_SECRET_LENGTH = 32;

/** The session secret as bytes. Throws when missing or too short. */
export function authSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret || secret.length < MIN_AUTH_SECRET_LENGTH) {
    throw new Error(
      `AUTH_SECRET is missing or shorter than ${MIN_AUTH_SECRET_LENGTH} characters. ` +
        'Generate one with `openssl rand -base64 48` and set it in .env before starting Madar HMS.',
    );
  }
  return new TextEncoder().encode(secret);
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

/**
 * Fail fast at startup. Called from `instrumentation.register()`, which Next
 * runs once per server instance (not during `next build`).
 */
export function assertServerEnv(): void {
  authSecret();
}
