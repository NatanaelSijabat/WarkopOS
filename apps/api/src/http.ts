import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import { COOKIE_NAME, CSRF_COOKIE_NAME, type Role, ROLES } from './config';
import { db } from './db';
import { badRequest, forbidden, unauthorized } from './lib/errors';
import { randomToken, sha256 } from './lib/crypto';

export interface AppVariables {
  requestId: string;
  tenantId: string;
  userId: string;
  role: Role;
  actorLabel: string;
}

export type AppEnv = { Variables: AppVariables };

export const requestIdMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const incoming = c.req.header('x-request-id');
  c.set('requestId', incoming && /^[a-zA-Z0-9_-]{1,64}$/.test(incoming) ? incoming : randomToken(12));
  c.header('X-Request-Id', c.get('requestId'));
  await next();
};

/** Double-submit CSRF token plus Origin validation and SameSite cookies. */
export const csrfMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('origin');
    if (origin) {
      const host = c.req.header('host') ?? '';
      const devOrigins =
        process.env.NODE_ENV === 'production' ? [] : ['localhost:3300', '127.0.0.1:3300'];
      let allowed = false;
      try {
        const originHost = new URL(origin).host;
        allowed = originHost === host || devOrigins.includes(originHost) || process.env.WEB_ORIGIN === origin;
      } catch {
        allowed = false;
      }
      if (!allowed) throw forbidden('Cross-origin request rejected');
    }

    // Public endpoints and login are not authenticated by a browser session cookie.
    const isPublic = c.req.path.startsWith('/api/public/') || c.req.path === '/api/auth/login';
    const hasSession = Boolean(getCookie(c, COOKIE_NAME));
    if (isPublic && !hasSession) {
      await next();
      return;
    }
    const cookieToken = getCookie(c, CSRF_COOKIE_NAME);
    const headerToken = c.req.header('x-csrf-token');
    if (!cookieToken || !headerToken || cookieToken !== headerToken) {
      throw forbidden('Invalid CSRF token');
    }
  }
  await next();
};

/** Owner surfaces are restricted to OWNER/MANAGER regardless of UI state. */
export const ownerGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const role = c.get('role');
  if (role !== 'OWNER' && role !== 'MANAGER') throw forbidden();
  await next();
};

/** Deterministic primary-tenant selection for multi-membership users (earliest membership wins). */
export function sortMembershipsDeterministically<T extends { tenantId: string; createdAt: Date }>(
  memberships: readonly T[],
): T[] {
  return [...memberships].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.tenantId.localeCompare(b.tenantId),
  );
}

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, COOKIE_NAME);
  if (!token) throw unauthorized();

  const session = await db.authSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { memberships: true } } },
  });
  if (!session || session.expiresAt.getTime() < Date.now() || session.user.status !== 'ACTIVE') {
    throw unauthorized('Session expired or invalid');
  }

  const requestedTenant = c.req.query('tenant');
  const memberships = sortMembershipsDeterministically(
    session.user.memberships.filter((m) => m.status === 'ACTIVE'),
  );
  const membership = requestedTenant
    ? memberships.find((m) => m.tenantId === requestedTenant)
    : memberships[0];
  if (!membership || !ROLES.includes(membership.role as Role)) {
    throw requestedTenant ? forbidden('No active membership for this tenant') : forbidden('No active tenant membership');
  }

  c.set('tenantId', membership.tenantId);
  c.set('userId', session.userId);
  c.set('role', membership.role as Role);
  c.set('actorLabel', session.user.name);
  await next();
});

export async function jsonBody<T extends z.ZodTypeAny>(
  c: Context<AppEnv>,
  schema: T,
): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw badRequest('Request body must be valid JSON');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw badRequest('Validation failed', parsed.error.flatten());
  return parsed.data as z.infer<T>;
}

export function query<T extends z.ZodTypeAny>(c: Context<AppEnv>, schema: T): z.infer<T> {
  const raw: Record<string, string> = {};
  for (const [key, value] of Object.entries(c.req.query())) raw[key] = value;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw badRequest('Invalid query parameters', parsed.error.flatten());
  return parsed.data as z.infer<T>;
}

export function requireRole(c: Context<AppEnv>, roles: readonly Role[]): void {
  if (!roles.includes(c.get('role'))) throw forbidden();
}
