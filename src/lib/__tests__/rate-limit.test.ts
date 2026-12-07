import { describe, expect, it } from 'vitest';
import {
  checkLoginAttempts, loginKeys, recordLoginFailure, resetLoginAttempts,
  resetRateLimiters, SlidingWindowLimiter,
} from '../rate-limit';

function makeLimiter(start = 1_000_000) {
  let now = start;
  const limiter = new SlidingWindowLimiter(
    { max: 3, windowMs: 60_000, lockoutMs: 300_000 },
    () => now,
  );
  return { limiter, advance: (ms: number) => { now += ms; }, at: () => now };
}

describe('login rate limiting', () => {
  it('allows attempts below the limit', () => {
    const { limiter } = makeLimiter();
    expect(limiter.check(['ip:1.2.3.4']).allowed).toBe(true);
    limiter.fail(['ip:1.2.3.4']);
    limiter.fail(['ip:1.2.3.4']);
    expect(limiter.check(['ip:1.2.3.4']).allowed).toBe(true);
  });

  it('locks the key after the limit is reached', () => {
    const { limiter } = makeLimiter();
    for (let i = 0; i < 3; i++) limiter.fail(['account:a@b.com']);
    const decision = limiter.check(['account:a@b.com']);
    expect(decision.allowed).toBe(false);
    expect(decision.retryAfterSec).toBe(300);
    expect(decision.blockedKey).toBe('account:a@b.com');
  });

  it('a blocked key blocks the whole attempt (IP or account)', () => {
    const { limiter } = makeLimiter();
    for (let i = 0; i < 3; i++) limiter.fail(['ip:9.9.9.9']);
    const decision = limiter.check(['ip:9.9.9.9', 'account:new@b.com']);
    expect(decision.allowed).toBe(false);
  });

  it('releases the lock after the lockout window', () => {
    const { limiter, advance } = makeLimiter();
    for (let i = 0; i < 3; i++) limiter.fail(['ip:1.1.1.1']);
    expect(limiter.check(['ip:1.1.1.1']).allowed).toBe(false);
    advance(300_001);
    expect(limiter.check(['ip:1.1.1.1']).allowed).toBe(true);
  });

  it('forgets old failures outside the window', () => {
    const { limiter, advance } = makeLimiter();
    limiter.fail(['ip:2.2.2.2']);
    limiter.fail(['ip:2.2.2.2']);
    advance(61_000);
    limiter.fail(['ip:2.2.2.2']);
    expect(limiter.check(['ip:2.2.2.2']).allowed).toBe(true);
  });

  it('clears the counter on success', () => {
    const { limiter } = makeLimiter();
    limiter.fail(['ip:3.3.3.3']);
    limiter.fail(['ip:3.3.3.3']);
    limiter.reset(['ip:3.3.3.3']);
    limiter.fail(['ip:3.3.3.3']);
    expect(limiter.check(['ip:3.3.3.3']).allowed).toBe(true);
  });

  it('tracks keys independently', () => {
    const { limiter } = makeLimiter();
    for (let i = 0; i < 3; i++) limiter.fail(['account:a@b.com']);
    expect(limiter.check(['account:a@b.com']).allowed).toBe(false);
    expect(limiter.check(['account:other@b.com']).allowed).toBe(true);
  });
});

describe('login gate (account vs IP)', () => {
  it('locks the account that failed, not everyone behind the same IP', () => {
    resetRateLimiters();
    const ip = '10.0.0.1';
    const victim = loginKeys(ip, 'victim@clinic.test');
    for (let i = 0; i < 5; i++) recordLoginFailure(victim);
    expect(checkLoginAttempts(victim).allowed).toBe(false);
    expect(checkLoginAttempts(loginKeys(ip, 'colleague@clinic.test')).allowed).toBe(true);
    resetRateLimiters();
  });

  it('locks an IP that sprays many different accounts', () => {
    resetRateLimiters();
    const ip = '10.0.0.2';
    for (let i = 0; i < 25; i++) recordLoginFailure(loginKeys(ip, `user${i}@clinic.test`));
    expect(checkLoginAttempts(loginKeys(ip, 'fresh@clinic.test')).allowed).toBe(false);
    expect(checkLoginAttempts(loginKeys('10.0.0.3', 'fresh@clinic.test')).allowed).toBe(true);
    resetRateLimiters();
  });

  it('a successful login clears that account and its IP counter', () => {
    resetRateLimiters();
    const keys = loginKeys('10.0.0.4', 'again@clinic.test');
    recordLoginFailure(keys);
    recordLoginFailure(keys);
    resetLoginAttempts(keys);
    for (let i = 0; i < 4; i++) recordLoginFailure(keys);
    expect(checkLoginAttempts(keys).allowed).toBe(true);
    resetRateLimiters();
  });
});
