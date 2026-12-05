import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { COOKIE_NAME, SESSION_TTL_MS } from '../config';
import { db } from '../db';
import { randomToken, sha256, verifyPassword } from '../lib/crypto';
import { unauthorized } from '../lib/errors';
import { authMiddleware, jsonBody, type AppEnv } from '../http';
import { loginSchema } from '../schemas';

export const authRoutes = new Hono<AppEnv>();

authRoutes.post('/login', async (c) => {
  const body = await jsonBody(c, loginSchema);
  const user = await db.user.findUnique({
    where: { email: body.email },
    include: { memberships: { include: { tenant: true } } },
  });
  if (!user || user.status !== 'ACTIVE' || !(await verifyPassword(body.password, user.passwordHash))) {
    throw unauthorized('Invalid email or password');
  }
  const memberships = user.memberships.filter(
    (m) => m.status === 'ACTIVE' && m.tenant.status === 'ACTIVE',
  );
  if (memberships.length === 0) throw unauthorized('No active tenant membership');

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
});

authRoutes.use('/me', authMiddleware);
authRoutes.use('/logout', authMiddleware);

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
    memberships: user.memberships
      .filter((m) => m.status === 'ACTIVE')
      .map((m) => ({
        tenantId: m.tenantId,
        tenantName: m.tenant.name,
        role: m.role,
      })),
  });
});

authRoutes.post('/logout', async (c) => {
  const token = getCookie(c, COOKIE_NAME);
  if (token) await db.authSession.deleteMany({ where: { tokenHash: sha256(token) } });
  deleteCookie(c, COOKIE_NAME, { path: '/' });
  return c.json({ ok: true });
});
