import type { Context, MiddlewareHandler } from 'hono';
import { sha256 } from './crypto';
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
  /** Optional caller dimension (e.g. public capability token). Hashed before use as a bucket key. */
  keyDimension?: (c: Context) => string | undefined;
}

const buckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Fixed-window rate limiter. Without a dimension it is keyed by trusted IP.
 * With a dimension (public capability token) the bucket is scoped by both the
 * hashed dimension and the trusted IP; with TRUST_PROXY=0 the IP part is the
 * constant "direct", so distinct tabs/tokens no longer share one global bucket.
 */
export function rateLimit(options: RateLimitOptions): MiddlewareHandler {
  return async (c, next) => {
    const now = Date.now();
    const dimension = options.keyDimension?.(c);
    const clientIp = trustedClientIp(c);
    const key = `${options.keyPrefix}:${dimension ? sha256(`${dimension}:${clientIp}`) : clientIp}`;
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
