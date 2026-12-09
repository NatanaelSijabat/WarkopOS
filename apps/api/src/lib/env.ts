import { validateTimezone } from './time';

/** Fails fast on unsafe configuration before the server starts accepting requests. */
export function validateEnv(): void {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

  const secret = process.env.SESSION_SECRET ?? '';
  if (nodeEnv === 'production') {
    if (secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters in production');
    if (process.env.ALLOW_DEMO_SEED === '1') throw new Error('ALLOW_DEMO_SEED must not be set in production');
  }

  const trust = Number(process.env.TRUST_PROXY ?? 0);
  if (!Number.isInteger(trust) || trust < 0 || trust > 5) {
    throw new Error('TRUST_PROXY must be an integer between 0 and 5');
  }
  const timezone = process.env.BUSINESS_TIMEZONE;
  if (timezone && !validateTimezone(timezone)) throw new Error(`Invalid BUSINESS_TIMEZONE: ${timezone}`);
}
