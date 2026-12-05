import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import { audit } from '../audit';
import { parseSettings } from '../config';
import { db } from '../db';
import { AppError, notFound } from '../lib/errors';
import { jsonBody, type AppEnv } from '../http';
import { createOrderSchema } from '../schemas';
import { createOrder } from '../services/orders';
import { findTableByPublicToken } from '../services/sessions';

export const publicRoutes = new Hono<AppEnv>();

const tokenPattern = /^[A-Za-z0-9_-]{16,128}$/;

function requireToken(token: string | undefined): string {
  if (!token || !tokenPattern.test(token)) throw notFound('Invalid table link');
  return token;
}

const buckets = new Map<string, { count: number; resetAt: number }>();
const publicRateLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const key = `${c.req.path}:${c.req.header('x-forwarded-for') ?? c.req.header('host') ?? 'unknown'}`;
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + 60_000 });
  } else if (bucket.count >= 20) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many requests');
  } else {
    bucket.count += 1;
  }
  if (buckets.size > 5000) buckets.clear();
  await next();
};

publicRoutes.get('/tables/:token/menu', async (c) => {
  const token = requireToken(c.req.param('token'));
  const table = await findTableByPublicToken(db, token);
  if (!table || !table.tokenActive) throw notFound('Invalid table link');

  const [tenant, categories, items] = await Promise.all([
    db.tenant.findUnique({ where: { id: table.tenantId } }),
    db.menuCategory.findMany({
      where: { tenantId: table.tenantId, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    db.menuItem.findMany({
      where: { tenantId: table.tenantId, archivedAt: null },
      orderBy: { name: 'asc' },
    }),
  ]);
  if (!tenant) throw notFound('Invalid table link');
  const settings = parseSettings(tenant.settings);

  return c.json({
    table: {
      id: table.id,
      tableNumber: table.tableNumber,
      displayName: table.displayName,
    },
    business: {
      name: tenant.name,
      timezone: tenant.timezone,
      qrisMerchantName: settings.qrisMerchantName,
    },
    categories: categories.map((category) => ({
      id: category.id,
      name: category.name,
      items: items
        .filter((item) => item.categoryId === category.id)
        .map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description,
          price: item.price,
          isAvailable: item.isAvailable && !item.archivedAt,
          station: item.station,
        })),
    })),
    ordering: { anonymous: true, waiterAssistanceAvailable: true },
  });
});

publicRoutes.post('/tables/:token/orders', publicRateLimit, async (c) => {
  const token = requireToken(c.req.param('token'));
  const table = await findTableByPublicToken(db, token);
  if (!table || !table.tokenActive) throw notFound('Invalid table link');
  const body = await jsonBody(c, createOrderSchema);
  const result = await createOrder({
    tenantId: table.tenantId,
    tableId: table.id,
    source: 'CUSTOMER_QR',
    actorUserId: null,
    actorLabel: `Customer @ ${table.displayName}`,
    notes: body.notes,
    idempotencyKey: body.idempotencyKey,
    items: body.items,
    requestId: c.get('requestId'),
  });
  return c.json(
    {
      order: {
        id: result.order.id,
        orderNumber: result.order.orderNumber,
        status: result.order.status,
        total: result.order.total,
        table: result.order.tableSession.table.displayName,
      },
      // Returned once. Only the hash is stored.
      statusToken: result.publicOrderToken ?? undefined,
      created: result.created,
    },
    201,
  );
});

publicRoutes.get('/orders/:token', async (c) => {
  const token = requireToken(c.req.param('token'));
  const order = await db.order.findUnique({
    where: { publicOrderTokenHash: hashToken(token) },
    include: { items: true, tableSession: { include: { table: true } } },
  });
  if (!order) throw notFound('Order not found');
  return c.json({
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      notes: order.notes,
      total: order.total,
      createdAt: order.createdAt.toISOString(),
      table: order.tableSession.table.displayName,
      items: order.items.map((item) => ({
        name: item.itemNameSnapshot,
        quantity: item.quantity,
        notes: item.notes,
        lineTotal: item.lineTotal,
      })),
    },
  });
});

publicRoutes.post('/tables/:token/call-waiter', publicRateLimit, async (c) => {
  const token = requireToken(c.req.param('token'));
  const table = await findTableByPublicToken(db, token);
  if (!table || !table.tokenActive) throw notFound('Invalid table link');
  const session = await db.tableSession.findFirst({
    where: { tenantId: table.tenantId, tableId: table.id, status: 'OPEN' },
    orderBy: { openedAt: 'desc' },
  });
  const call = await db.waiterCall.create({
    data: {
      tenantId: table.tenantId,
      tableId: table.id,
      tableSessionId: session?.id ?? null,
      note: null,
    },
  });
  await db.diningTable.update({ where: { id: table.id }, data: { status: 'NEEDS_ATTENTION' } });
  await audit(db, {
    tenantId: table.tenantId,
    actorLabel: `Customer @ ${table.displayName}`,
    action: 'WAITER_CALLED',
    entityType: 'WAITER_CALL',
    entityId: call.id,
    requestId: c.get('requestId'),
  });
  return c.json({ ok: true, callId: call.id }, 201);
});

// Imported late to keep hash usage explicit in this module.
import { sha256 as hashToken } from '../lib/crypto';
