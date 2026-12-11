import { Hono } from 'hono';
import { ORDER_STATUSES } from '../config';
import { db } from '../db';
import { notFound } from '../lib/errors';
import { beforeCursor, decodeCursor, paginate } from '../lib/pagination';
import { jsonBody, query, requireRole, type AppEnv } from '../http';
import { cancelSchema, createOrderSchema, statusChangeSchema } from '../schemas';
import { getBill } from '../services/billing';
import { cancelOrder, changeOrderStatus, createOrder } from '../services/orders';
import { z } from 'zod';

export const staffRoutes = new Hono<AppEnv>();

const orderInclude = {
  items: true,
  tableSession: { include: { table: true } },
} as const;

staffRoutes.get('/menu', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'WAITER', 'KITCHEN']);
  const categories = await db.menuCategory.findMany({
    where: { tenantId: c.get('tenantId'), isActive: true },
    include: { items: { where: { archivedAt: null }, orderBy: { name: 'asc' } } },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
  return c.json({
    categories: categories.map((category) => ({
      id: category.id,
      name: category.name,
      items: category.items.map((item) => ({
        id: item.id,
        name: item.name,
        price: item.price,
        isAvailable: item.isAvailable,
        station: item.station,
      })),
    })),
  });
});

staffRoutes.get('/tables', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'WAITER', 'CASHIER']);
  const tenantId = c.get('tenantId');
  const tables = await db.diningTable.findMany({
    where: { tenantId },
    include: {
      sessions: {
        where: { status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
        take: 1,
        include: {
          orders: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, adjustmentTotal: true } },
          payments: { where: { status: 'PAID' }, select: { amount: true } },
        },
      },
    },
    orderBy: { tableNumber: 'asc' },
  });
  return c.json({
    tables: tables.map((table) => {
      const session = table.sessions[0];
      const billed = session
        ? session.orders.reduce((s, o) => s + o.subtotal + o.adjustmentTotal, 0)
        : 0;
      const paid = session ? session.payments.reduce((s, p) => s + p.amount, 0) : 0;
      return {
        id: table.id,
        tableNumber: table.tableNumber,
        displayName: table.displayName,
        status: table.status,
        tokenActive: table.tokenActive,
        openSession: session
          ? {
              id: session.id,
              openedAt: session.openedAt.toISOString(),
              balance: Math.max(0, billed - paid),
            }
          : null,
      };
    }),
  });
});

staffRoutes.get('/orders', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'WAITER', 'KITCHEN']);
  const { status, limit, cursor } = query(
    c,
    z.object({
      status: z.enum(ORDER_STATUSES).optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
      cursor: z.string().max(500).optional(),
    }),
  );
  const pageSize = limit ?? 100;
  const orders = await db.order.findMany({
    where: {
      tenantId: c.get('tenantId'),
      ...(status ? { status } : {}),
      ...beforeCursor(decodeCursor(cursor), 'createdAt'),
    },
    include: orderInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: pageSize + 1,
  });
  const paged = paginate(orders, pageSize, (order) => order.createdAt, (order) => order.id);
  const role = c.get('role');
  const visibleOrders = paged.items.map((order) => serializeOrder(order, role));
  const summary = visibleOrders.reduce(
    (acc, order) => {
      const total = typeof order.total === 'number' ? order.total : 0;
      if (order.status === 'CANCELLED') acc.cancelled += total;
      else if (order.status === 'SERVED') acc.served += total;
      else acc.active += total;
      return acc;
    },
    { active: 0, served: 0, cancelled: 0 },
  );
  c.header('X-Order-Financial-Summary', JSON.stringify(summary));
  return c.json({ orders: visibleOrders, summary, nextCursor: paged.nextCursor });
});

staffRoutes.get('/orders/:id', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'WAITER', 'KITCHEN']);
  const order = await db.order.findFirst({
    where: { id: c.req.param('id'), tenantId: c.get('tenantId') },
    include: orderInclude,
  });
  if (!order) throw notFound('Order not found');
  return c.json({ order: serializeOrder(order, c.get('role')) });
});

staffRoutes.post('/orders', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'WAITER']);
  const body = await jsonBody(c, createOrderSchema);
  const result = await createOrder({
    tenantId: c.get('tenantId'),
    sessionId: body.sessionId,
    tableId: body.tableId,
    source: 'WAITER',
    actorUserId: c.get('userId'),
    actorLabel: c.get('actorLabel'),
    role: c.get('role'),
    notes: body.notes,
    idempotencyKey: body.idempotencyKey,
    items: body.items,
    requestId: c.get('requestId'),
  });
  return c.json({ order: serializeOrder(result.order, c.get('role')), created: result.created }, 201);
});

staffRoutes.patch('/orders/:id/status', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'WAITER', 'KITCHEN']);
  const body = await jsonBody(c, statusChangeSchema);
  const order = await changeOrderStatus({
    tenantId: c.get('tenantId'),
    actorUserId: c.get('userId'),
    actorLabel: c.get('actorLabel'),
    role: c.get('role'),
    requestId: c.get('requestId'),
    orderId: c.req.param('id'),
    to: body.status,
    reason: body.reason,
  });
  return c.json({ order: serializeOrder(order, c.get('role')) });
});

staffRoutes.post('/orders/:id/cancel', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'WAITER', 'KITCHEN']);
  const body = await jsonBody(c, cancelSchema);
  const order = await cancelOrder({
    tenantId: c.get('tenantId'),
    actorUserId: c.get('userId'),
    actorLabel: c.get('actorLabel'),
    role: c.get('role'),
    requestId: c.get('requestId'),
    orderId: c.req.param('id'),
    reason: body.reason,
  });
  return c.json({ order: serializeOrder(order, c.get('role')) });
});

staffRoutes.get('/sessions/:id/bill', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  const bill = await getBill(c.get('tenantId'), c.req.param('id'));
  return c.json({ bill });
});

staffRoutes.get('/waiter-calls', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'WAITER']);
  const calls = await db.waiterCall.findMany({
    where: { tenantId: c.get('tenantId'), status: 'OPEN' },
    include: { table: true },
    orderBy: { createdAt: 'desc' },
  });
  return c.json({
    calls: calls.map((call) => ({
      id: call.id,
      table: call.table.displayName,
      createdAt: call.createdAt.toISOString(),
    })),
  });
});

staffRoutes.post('/waiter-calls/:id/ack', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'WAITER']);
  const call = await db.waiterCall.findFirst({
    where: { id: c.req.param('id'), tenantId: c.get('tenantId'), status: 'OPEN' },
  });
  if (!call) throw notFound('Call not found');
  await db.$transaction(async (tx) => {
    await tx.waiterCall.update({ where: { id: call.id }, data: { status: 'ACKNOWLEDGED' } });
    const table = await tx.diningTable.findUnique({ where: { id: call.tableId } });
    if (table && table.status === 'NEEDS_ATTENTION') {
      const session = await tx.tableSession.findFirst({
        where: { tenantId: c.get('tenantId'), tableId: call.tableId, status: 'OPEN' },
      });
      await tx.diningTable.update({
        where: { id: call.tableId },
        data: { status: session ? 'OCCUPIED' : 'AVAILABLE' },
      });
    }
  });
  return c.json({ ok: true });
});

function serializeOrder(order: {
  id: string;
  orderNumber: string;
  status: string;
  source: string;
  notes: string | null;
  subtotal: number;
  adjustmentTotal: number;
  total: number;
  createdAt: Date;
  updatedAt: Date;
  tableSession: { table: { displayName: string; tableNumber: string } };
  items: {
    id: string;
    itemNameSnapshot: string;
    unitPriceSnapshot: number;
    quantity: number;
    notes: string | null;
    lineTotal: number;
    station: string;
  }[];
}, role?: string) {
  const redactFinancials = role === 'KITCHEN';
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    source: order.source,
    notes: order.notes,
    subtotal: redactFinancials ? null : order.subtotal,
    total: redactFinancials ? null : order.total,
    financialsRedacted: redactFinancials,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    table: order.tableSession.table.displayName || order.tableSession.table.tableNumber,
    items: order.items.map((item) => ({
      id: item.id,
      name: item.itemNameSnapshot,
      unitPrice: redactFinancials ? null : item.unitPriceSnapshot,
      quantity: item.quantity,
      notes: item.notes,
      lineTotal: redactFinancials ? null : item.lineTotal,
      station: item.station,
    })),
  };
}
