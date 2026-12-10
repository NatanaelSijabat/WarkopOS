import { Hono } from 'hono';
import { audit } from '../audit';
import { parseSettings } from '../config';
import { db } from '../db';
import { notFound } from '../lib/errors';
import { rateLimit } from '../lib/access';
import { sha256 } from '../lib/crypto';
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

const byToken = (c: { req: { param(name: string): string } }) => c.req.param('token');
const menuLimit = rateLimit({ keyPrefix: 'public-menu', limit: 120, windowMs: 60_000, keyDimension: byToken });
const orderLimit = rateLimit({ keyPrefix: 'public-order', limit: 30, windowMs: 60_000, keyDimension: byToken });
const statusLimit = rateLimit({ keyPrefix: 'public-status', limit: 120, windowMs: 60_000, keyDimension: byToken });
const waiterLimit = rateLimit({ keyPrefix: 'public-waiter', limit: 20, windowMs: 60_000, keyDimension: byToken });

publicRoutes.get('/tables/:token/menu', menuLimit, async (c) => {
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

publicRoutes.post('/tables/:token/orders', orderLimit, async (c) => {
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
        orderNumber: result.order.orderNumber,
        status: result.order.status,
        total: result.order.total,
        table: result.order.tableSession.table.displayName,
      },
      // Deterministic capability token; regenerated on idempotent retries.
      statusToken: result.statusToken,
      created: result.created,
    },
    201,
  );
});

publicRoutes.get('/orders/:token', statusLimit, async (c) => {
  const token = requireToken(c.req.param('token'));
  const order = await db.order.findUnique({
    where: { publicOrderTokenHash: sha256(token) },
    include: { items: true, tableSession: { include: { table: true, tenant: true } } },
  });
  if (!order) throw notFound('Order not found');
  return c.json({
    order: {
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
    businessTimezone: order.tableSession.tenant.timezone,
  });
});

publicRoutes.post('/tables/:token/call-waiter', waiterLimit, async (c) => {
  const token = requireToken(c.req.param('token'));
  const table = await findTableByPublicToken(db, token);
  if (!table || !table.tokenActive) throw notFound('Invalid table link');
  const session = await db.tableSession.findFirst({
    where: { tenantId: table.tenantId, tableId: table.id, status: 'OPEN' },
    orderBy: { openedAt: 'desc' },
  });
  await db.$transaction(async (tx) => {
    const call = await tx.waiterCall.create({
      data: { tenantId: table.tenantId, tableId: table.id, tableSessionId: session?.id ?? null },
    });
    await tx.diningTable.update({ where: { id: table.id }, data: { status: 'NEEDS_ATTENTION' } });
    await audit(tx, {
      tenantId: table.tenantId,
      actorLabel: `Customer @ ${table.displayName}`,
      action: 'WAITER_CALLED',
      entityType: 'WAITER_CALL',
      entityId: call.id,
      requestId: c.get('requestId'),
    });
  });
  return c.json({ ok: true }, 201);
});
