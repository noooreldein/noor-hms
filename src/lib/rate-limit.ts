/**
 * Login throttling.
 *
 * Dependency-free sliding-window limiter with a lockout. Kept in process
 * memory, which is enough for the single-node deployment this product targets
 * (`next start` on one host). If the app is ever scaled to several instances,
 * this store must move to a shared one (Redis/Postgres); the rules below stay
 * the same.
 */

export interface RateLimitRule {
  /** Failures allowed inside the window before a lockout starts. */
  max: number;
  /** Sliding window length in ms. */
  windowMs: number;
  /** How long a locked key stays blocked, in ms. */
  lockoutMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  /** Seconds until the caller may retry (only when blocked). */
  retryAfterSec: number;
  /** The key that triggered the block. */
  blockedKey?: string;
}

interface Bucket {
  failures: number[];
  lockedUntil: number;
}

const MAX_BUCKETS = 10_000;

export class SlidingWindowLimiter {
  private buckets = new Map<string, Bucket>();

  constructor(
    private readonly rule: RateLimitRule,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Can this combination of keys proceed? A single blocked key blocks all. */
  check(keys: string[]): RateLimitDecision {
    const t = this.now();
    let retryAfterSec = 0;
    let blockedKey: string | undefined;

    for (const key of keys) {
      const bucket = this.buckets.get(key);
      if (!bucket) continue;
      this.prune(bucket, t);
      if (bucket.lockedUntil > t) {
        const wait = Math.ceil((bucket.lockedUntil - t) / 1000);
        if (wait > retryAfterSec) { retryAfterSec = wait; blockedKey = key; }
        continue;
      }
      if (bucket.failures.length >= this.rule.max) {
        // window is full: start the lockout now
        bucket.lockedUntil = t + this.rule.lockoutMs;
        const wait = Math.ceil(this.rule.lockoutMs / 1000);
        if (wait > retryAfterSec) { retryAfterSec = wait; blockedKey = key; }
      }
    }

    return retryAfterSec > 0
      ? { allowed: false, retryAfterSec, blockedKey }
      : { allowed: true, retryAfterSec: 0 };
  }

  /** Record a failed attempt (a wrong password, an invalid code). */
  fail(keys: string[]): void {
    const t = this.now();
    if (this.buckets.size > MAX_BUCKETS) this.sweep(t);
    for (const key of keys) {
      const bucket = this.buckets.get(key) ?? { failures: [], lockedUntil: 0 };
      this.prune(bucket, t);
      bucket.failures.push(t);
      if (bucket.failures.length >= this.rule.max) {
        bucket.lockedUntil = Math.max(bucket.lockedUntil, t + this.rule.lockoutMs);
        bucket.failures = [];
      }
      this.buckets.set(key, bucket);
    }
  }

  /** Clear the counters after a successful login. */
  reset(keys: string[]): void {
    for (const key of keys) this.buckets.delete(key);
  }

  private prune(bucket: Bucket, t: number): void {
    const cutoff = t - this.rule.windowMs;
    if (bucket.failures.length) bucket.failures = bucket.failures.filter(at => at > cutoff);
    if (bucket.lockedUntil && bucket.lockedUntil <= t) bucket.lockedUntil = 0;
  }

  private sweep(t: number): void {
    for (const [key, bucket] of this.buckets) {
      this.prune(bucket, t);
      if (!bucket.failures.length && !bucket.lockedUntil) this.buckets.delete(key);
    }
  }
}

const minutes = (n: number) => n * 60 * 1000;

function intFromEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
}

let accountLimiter: SlidingWindowLimiter | null = null;
let ipLimiter: SlidingWindowLimiter | null = null;
let verificationLimiter: SlidingWindowLimiter | null = null;

/**
 * Per-account limiter: a handful of wrong passwords locks that account.
 * Per-IP limiter: a much higher ceiling, because a whole clinic often shares
 * one NAT address — it is there to stop spraying across many accounts, not to
 * lock the building out because one person forgot their password.
 */
function getAccountLimiter(): SlidingWindowLimiter {
  accountLimiter ??= new SlidingWindowLimiter({
    max: intFromEnv('AUTH_RATE_LIMIT_MAX', 5),
    windowMs: minutes(intFromEnv('AUTH_RATE_LIMIT_WINDOW_MIN', 15)),
    lockoutMs: minutes(intFromEnv('AUTH_RATE_LIMIT_LOCKOUT_MIN', 15)),
  });
  return accountLimiter;
}

function getIpLimiter(): SlidingWindowLimiter {
  ipLimiter ??= new SlidingWindowLimiter({
    max: intFromEnv('AUTH_IP_RATE_LIMIT_MAX', 25),
    windowMs: minutes(intFromEnv('AUTH_RATE_LIMIT_WINDOW_MIN', 15)),
    lockoutMs: minutes(intFromEnv('AUTH_RATE_LIMIT_LOCKOUT_MIN', 15)),
  });
  return ipLimiter;
}

/** Verification emails and token checks: 10 per IP per 15 minutes. */
export function getVerificationLimiter(): SlidingWindowLimiter {
  verificationLimiter ??= new SlidingWindowLimiter({
    max: intFromEnv('VERIFY_RATE_LIMIT_MAX', 10),
    windowMs: minutes(15),
    lockoutMs: minutes(15),
  });
  return verificationLimiter;
}

/** Test hook: drop the memoised limiters so env changes take effect. */
export function resetRateLimiters(): void {
  accountLimiter = null;
  ipLimiter = null;
  verificationLimiter = null;
}

export interface LoginKeys {
  ip: string;
  account: string;
}

export function loginKeys(ip: string, email: string, scope = 'clinic'): LoginKeys {
  return { ip: `${scope}-ip:${ip}`, account: `${scope}-account:${String(email).trim().toLowerCase()}` };
}

/** Both limits must allow the attempt. */
export function checkLoginAttempts(keys: LoginKeys): RateLimitDecision {
  const account = getAccountLimiter().check([keys.account]);
  if (!account.allowed) return account;
  return getIpLimiter().check([keys.ip]);
}

export function recordLoginFailure(keys: LoginKeys): void {
  getAccountLimiter().fail([keys.account]);
  getIpLimiter().fail([keys.ip]);
}

export function resetLoginAttempts(keys: LoginKeys): void {
  getAccountLimiter().reset([keys.account]);
  getIpLimiter().reset([keys.ip]);
}

/**
 * Client IP for throttling. Behind the reverse proxy this deployment assumes,
 * `x-forwarded-for` holds the real client first. The header is spoofable when
 * the app is exposed directly, which is one more reason to keep it behind the
 * proxy (see docs/DEPLOYMENT.md).
 */
export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return headers.get('x-real-ip')?.trim() || 'unknown';
}

export function rateLimitResponse(retryAfterSec: number, message = 'محاولات كثيرة — أعد المحاولة بعد قليل'): Response {
  return Response.json({ error: message }, {
    status: 429,
    headers: { 'Retry-After': String(Math.max(1, retryAfterSec)) },
  });
}
