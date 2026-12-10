import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { COOKIE_NAME, CSRF_COOKIE_NAME, SESSION_TTL_MS } from '../config';
import { db } from '../db';
import { randomToken, sha256, verifyPassword, hashPassword } from '../lib/crypto';
import { trustedClientIp, rateLimit } from '../lib/access';
import { AppError, unauthorized } from '../lib/errors';
import { audit } from '../audit';
import { authMiddleware, jsonBody, sortMembershipsDeterministically, type AppEnv } from '../http';
import { loginSchema, passwordChangeSchema } from '../schemas';

const CSRF_COOKIE = CSRF_COOKIE_NAME;
const DEMO_EMAILS = new Set([
  'owner@warkop.demo',
  'cashier@warkop.demo',
  'waiter@warkop.demo',
  'kitchen@warkop.demo',
  'manager@warkop.demo',
  'owner@kopi.demo',
]);
const DUMMY_HASH = await hashPassword('not-a-real-account-password');

interface LoginAttempt {
  failures: number;
  blockedUntil: number;
}
const attempts = new Map<string, LoginAttempt>();

function attemptKey(ip: string, email: string): string {
  return `${ip}|${email}`;
}

function ensureAllowed(key: string): void {
  const attempt = attempts.get(key);
  if (attempt && attempt.blockedUntil > Date.now()) {
    const retryAfter = Math.ceil((attempt.blockedUntil - Date.now()) / 1000);
    throw new AppError(429, 'RATE_LIMITED', 'Too many failed login attempts', { retryAfter });
  }
}

function recordFailure(key: string): void {
  const current = attempts.get(key) ?? { failures: 0, blockedUntil: 0 };
  const failures = current.failures + 1;
  const delayMs = Math.min(1000 * 2 ** (failures - 1), 60_000);
  attempts.set(key, { failures, blockedUntil: Date.now() + delayMs });
  if (attempts.size > 5000) attempts.clear();
}

function recordSuccess(key: string): void {
  attempts.delete(key);
}

export const authRoutes = new Hono<AppEnv>();

authRoutes.post(
  '/login',
  rateLimit({ keyPrefix: 'login-ip', limit: 30, windowMs: 60_000 }),
  async (c) => {
    const body = await jsonBody(c, loginSchema);
    const email = body.email;
    const ip = trustedClientIp(c);
    const key = attemptKey(ip, email);
    ensureAllowed(key);

    const user =
      process.env.NODE_ENV === 'production' && DEMO_EMAILS.has(email)
        ? null
        : await db.user.findUnique({
            where: { email },
            include: { memberships: { include: { tenant: true } } },
          });

    // Always run a scrypt verification to avoid timing-based account enumeration.
    const validPassword = await verifyPassword(body.password, user?.passwordHash ?? DUMMY_HASH);
    const memberships = sortMembershipsDeterministically(
      (user?.memberships ?? []).filter((m) => m.status === 'ACTIVE' && m.tenant.status === 'ACTIVE'),
    );
    if (!user || user.status !== 'ACTIVE' || !validPassword || memberships.length === 0) {
      recordFailure(key);
      throw unauthorized('Invalid email or password');
    }

    recordSuccess(key);
    await db.authSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    const token = randomToken(32);
    await db.authSession.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });
    setCookie(c, COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    });
    const csrf = randomToken(24);
    setCookie(c, CSRF_COOKIE, csrf, {
      httpOnly: false,
      sameSite: 'Lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    });
    return c.json({
      user: { id: user.id, name: user.name, email: user.email },
      memberships: memberships.map((m) => ({
        tenantId: m.tenantId,
        tenantName: m.tenant.name,
        role: m.role,
      })),
      tenantId: memberships[0]!.tenantId,
      role: memberships[0]!.role,
    });
  },
);

authRoutes.use('/me', authMiddleware);
authRoutes.use('/logout', authMiddleware);
authRoutes.use('/change-password', authMiddleware);

authRoutes.get('/me', async (c) => {
  const user = await db.user.findUnique({
    where: { id: c.get('userId') },
    include: { memberships: { include: { tenant: true } } },
  });
  if (!user) throw unauthorized();
  const tenant = await db.tenant.findUnique({ where: { id: c.get('tenantId') } });
  return c.json({
    user: { id: user.id, name: user.name, email: user.email },
    role: c.get('role'),
    tenantId: c.get('tenantId'),
    tenant: tenant && { id: tenant.id, name: tenant.name, timezone: tenant.timezone },
    memberships: sortMembershipsDeterministically(user.memberships.filter((m) => m.status === 'ACTIVE')).map(
      (m) => ({ tenantId: m.tenantId, tenantName: m.tenant.name, role: m.role }),
    ),
  });
});

authRoutes.post('/logout', async (c) => {
  const token = getCookie(c, COOKIE_NAME);
  if (token) await db.authSession.deleteMany({ where: { tokenHash: sha256(token) } });
  deleteCookie(c, COOKIE_NAME, { path: '/' });
  deleteCookie(c, CSRF_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

authRoutes.post('/change-password', async (c) => {
  const body = await jsonBody(c, passwordChangeSchema);
  const user = await db.user.findUnique({ where: { id: c.get('userId') } });
  if (!user || !(await verifyPassword(body.currentPassword, user.passwordHash))) {
    throw unauthorized('Invalid email or password');
  }
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(body.newPassword) },
    });
    await tx.authSession.deleteMany({ where: { userId: user.id } });
    await audit(tx, {
      tenantId: c.get('tenantId'),
      actorUserId: user.id,
      actorLabel: c.get('actorLabel'),
      action: 'PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: user.id,
      requestId: c.get('requestId'),
    });
  });
  deleteCookie(c, COOKIE_NAME, { path: '/' });
  deleteCookie(c, CSRF_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

/** Test helper to clear per-account backoff state between suites. */
export function clearLoginAttempts(): void {
  attempts.clear();
}
