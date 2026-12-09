import type { Context, MiddlewareHandler } from 'hono';
import { AppError } from './errors';

/**
 * Client IP is only taken from proxy headers when TRUST_PROXY > 0.
 * Default is zero so a direct deployment cannot be spoofed via X-Forwarded-For.
 */
export function trustedClientIp(c: Context): string {
  const trust = Number(process.env.TRUST_PROXY ?? 0);
  if (trust > 0) {
    const forwarded = c.req.header('x-forwarded-for');
    if (forwarded) {
      const candidate = forwarded.split(',')[0]?.trim() ?? '';
      if (isValidIp(candidate)) return candidate;
    }
    const realIp = c.req.header('x-real-ip')?.trim() ?? '';
    if (isValidIp(realIp)) return realIp;
  }
  return 'direct';
}

function isValidIp(value: string): boolean {
  return /^[0-9a-fA-F:.]{3,45}$/.test(value) && value.length <= 45;
}

export interface RateLimitOptions {
  keyPrefix: string;
  limit: number;
  windowMs: number;
}

const buckets = new Map<string, { count: number; resetAt: number }>();

/** Fixed-window rate limiter keyed by trusted IP plus a caller-supplied dimension. */
export function rateLimit(options: RateLimitOptions): MiddlewareHandler {
  return async (c, next) => {
    const now = Date.now();
    const key = `${options.keyPrefix}:${trustedClientIp(c)}`;
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
    } else if (bucket.count >= options.limit) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      c.header('Retry-After', String(retryAfter));
      throw new AppError(429, 'RATE_LIMITED', 'Too many requests');
    } else {
      bucket.count += 1;
    }
    if (buckets.size > 10_000) buckets.clear();
    await next();
  };
}

export function resetRateLimit(keyPrefix: string, clientIp: string): void {
  buckets.delete(`${keyPrefix}:${clientIp}`);
}

/** Test-only helper: removes all in-memory buckets between suites. */
export function clearAllRateLimits(): void {
  buckets.clear();
}
