import { Prisma } from '@prisma/client';
import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { ZodError } from 'zod';
import { db } from './db';
import { validateEnv } from './lib/env';
import { responseValidationMiddleware } from './lib/response-validation';
import { openapiDocument } from './openapi';
import { AppError } from './lib/errors';
import { authMiddleware, csrfMiddleware, ownerGuard, requestIdMiddleware, type AppEnv } from './http';
import { authRoutes } from './routes/auth';
import { publicRoutes } from './routes/public';
import { staffRoutes } from './routes/staff';
import { cashierRoutes } from './routes/cashier';
import { ownerRoutes } from './routes/owner';

validateEnv();

export const app = new Hono<AppEnv>();

function redactPath(path: string): string {
  return path
    .replace(/\/tables\/[A-Za-z0-9_-]{16,}/g, '/tables/[token]')
    .replace(/\/orders\/[A-Za-z0-9_-]{16,}/g, '/orders/[token]');
}

if (process.env.NODE_ENV !== 'test') {
  app.use('*', async (c, next) => {
    const started = Date.now();
    await next();
    console.log(
      JSON.stringify({
        level: 'info',
        method: c.req.method,
        path: redactPath(c.req.path),
        status: c.res.status,
        ms: Date.now() - started,
        requestId: c.get('requestId'),
        service: 'warkopos-api',
      }),
    );
  });
}

app.use('*', requestIdMiddleware);
app.use('*', responseValidationMiddleware);
app.use('/api/*', csrfMiddleware);
app.use('/api/staff/*', authMiddleware);
app.use('/api/cashier/*', authMiddleware);
app.use('/api/owner/*', authMiddleware);
app.use('/api/owner/*', ownerGuard);

app.get('/openapi.json', (c) => c.json(openapiDocument));

app.get('/health', async (c) => {
  try {
    await db.$queryRaw`SELECT 1`;
    return c.json({
      ok: true,
      database: 'up',
      time: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  } catch {
    console.error(`[${c.get('requestId') ?? 'unknown'}] database health check failed`);
    return c.json({ ok: false, database: 'down' }, 503);
  }
});

app.route('/api/auth', authRoutes);
app.route('/api/public', publicRoutes);
app.route('/api/staff', staffRoutes);
app.route('/api/cashier', cashierRoutes);
app.route('/api/owner', ownerRoutes);

app.onError((error, c) => {
  const requestId = c.get('requestId') ?? 'unknown';
  if (error instanceof AppError) {
    return c.json(
      { error: { code: error.code, message: error.message, details: error.details ?? null, requestId } },
      error.status as ContentfulStatusCode,
    );
  }
  if (error instanceof ZodError) {
    return c.json(
      { error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: error.flatten(), requestId } },
      400,
    );
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      return c.json(
        { error: { code: 'CONFLICT', message: 'A record with this value already exists', requestId } },
        409,
      );
    }
    if (error.code === 'P2025') {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Resource not found', requestId } }, 404);
    }
  }
  console.error(`[${requestId}]`, error);
  return c.json(
    { error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred', requestId } },
    500,
  );
});

app.notFound((c) =>
  c.json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found', requestId: c.get('requestId') } }, 404),
);

const port = Number(process.env.API_PORT ?? 8787);
if (import.meta.main) {
  const server = Bun.serve({ fetch: app.fetch, port });
  console.log(`WarkopOS API listening on http://localhost:${server.port}`);
}
