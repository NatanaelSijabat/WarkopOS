import { createHmac } from 'node:crypto';
import { sha256 } from './crypto';

export function serverSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SESSION_SECRET must be at least 16 characters in production');
    }
    return 'warkopos-local-development-secret';
  }
  return secret;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

export function payloadHash(value: unknown): string {
  return sha256(stableStringify(value));
}

/**
 * Deterministic, server-derived status token. It can be regenerated on an
 * idempotent retry without storing the raw token.
 */
export function orderStatusToken(tenantId: string, orderId: string, idempotencyKey: string): string {
  return createHmac('sha256', serverSecret())
    .update(`${tenantId}:${orderId}:${idempotencyKey}`)
    .digest('base64url');
}
