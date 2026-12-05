import { Prisma } from '@prisma/client';
import type { Role } from '../config';
import { ORDER_TRANSITIONS, type OrderStatus } from '../config';
import { audit } from '../audit';
import { db } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { randomToken, sha256 } from '../lib/crypto';
import { resolveOpenSession } from './sessions';

export interface OrderLineInput {
  menuItemId: string;
  quantity: number;
  notes?: string;
}

export interface ActorContext {
  tenantId: string;
  actorUserId: string | null;
  actorLabel: string;
  role?: Role;
  requestId: string;
}

export interface CreateOrderInput extends ActorContext {
  sessionId?: string;
  tableId?: string;
  source: 'CUSTOMER_QR' | 'WAITER';
  notes?: string;
  idempotencyKey: string;
  items: OrderLineInput[];
}

function orderInclude() {
  return { items: true, tableSession: { include: { table: true } } } as const;
}

/** Returns the authoritative persisted order, never trusting client totals. */
export async function createOrder(input: CreateOrderInput) {
  if (!input.idempotencyKey || input.idempotencyKey.length > 128) {
    throw badRequest('Invalid idempotency key');
  }
  if (input.items.length === 0) throw badRequest('At least one item is required');
  if (input.items.length > 100) throw badRequest('Too many items');
  for (const line of input.items) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 50) {
      throw badRequest('Quantity must be between 1 and 50');
    }
  }

  const existing = await db.order.findUnique({
    where: {
      tenantId_idempotencyKey: {
        tenantId: input.tenantId,
        idempotencyKey: input.idempotencyKey,
      },
    },
    include: orderInclude(),
  });
  if (existing) return { order: existing, created: false, publicOrderToken: null };

  const publicOrderToken = randomToken(24);

  try {
    const result = await db.$transaction(async (tx) => {
      const duplicate = await tx.order.findUnique({
        where: {
          tenantId_idempotencyKey: {
            tenantId: input.tenantId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: orderInclude(),
      });
      if (duplicate) return { order: duplicate, created: false, publicOrderToken: null };

      let sessionId = input.sessionId ?? null;
      if (!sessionId) {
        if (!input.tableId) throw badRequest('A table or session is required');
        const table = await tx.diningTable.findFirst({
          where: { id: input.tableId, tenantId: input.tenantId },
        });
        if (!table || !table.tokenActive) throw notFound('Table not found');
        sessionId = await resolveOpenSession(tx, input.tenantId, table.id, input.actorUserId);
      } else {
        const session = await tx.tableSession.findFirst({
          where: { id: sessionId, tenantId: input.tenantId, status: 'OPEN' },
        });
        if (!session) throw notFound('Open session not found');
      }

      const ids = [...new Set(input.items.map((i) => i.menuItemId))];
      const menuItems = await tx.menuItem.findMany({
        where: { tenantId: input.tenantId, id: { in: ids }, archivedAt: null },
      });
      const byId = new Map(menuItems.map((item) => [item.id, item]));

      let subtotal = 0;
      const lines = input.items.map((line) => {
        const item = byId.get(line.menuItemId);
        if (!item) throw badRequest(`Menu item ${line.menuItemId} is not available`);
        if (!item.isAvailable) throw badRequest(`${item.name} is currently unavailable`);
        const lineTotal = item.price * line.quantity;
        subtotal += lineTotal;
        return {
          tenantId: input.tenantId,
          menuItemId: item.id,
          itemNameSnapshot: item.name,
          unitPriceSnapshot: item.price,
          quantity: line.quantity,
          notes: line.notes?.trim() || null,
          lineTotal,
          station: item.station,
        };
      });

      const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}-${randomToken(3).toUpperCase()}`;
      const order = await tx.order.create({
        data: {
          tenantId: input.tenantId,
          tableSessionId: sessionId,
          orderNumber,
          source: input.source,
          status: 'SUBMITTED',
          notes: input.notes?.trim() || null,
          subtotal,
          adjustmentTotal: 0,
          total: subtotal,
          createdByUserId: input.actorUserId,
          publicOrderTokenHash: sha256(publicOrderToken),
          idempotencyKey: input.idempotencyKey,
          items: { create: lines },
        },
        include: orderInclude(),
      });

      await tx.diningTable.update({
        where: { id: order.tableSession.tableId },
        data: { status: 'OCCUPIED' },
      });

      await audit(tx, {
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        actorLabel: input.actorLabel,
        action: 'ORDER_CREATED',
        entityType: 'ORDER',
        entityId: order.id,
        after: {
          orderNumber,
          source: input.source,
          total: subtotal,
          items: lines.map((l) => ({
            name: l.itemNameSnapshot,
            price: l.unitPriceSnapshot,
            qty: l.quantity,
          })),
        },
        requestId: input.requestId,
      });

      return { order, created: true, publicOrderToken };
    });
    return result;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const raced = await db.order.findUnique({
        where: {
          tenantId_idempotencyKey: {
            tenantId: input.tenantId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: orderInclude(),
      });
      if (raced) return { order: raced, created: false, publicOrderToken: null };
    }
    throw error;
  }
}

export async function changeOrderStatus(
  input: ActorContext & { orderId: string; to: OrderStatus; reason?: string },
) {
  if (input.role && !['OWNER', 'MANAGER', 'WAITER', 'KITCHEN'].includes(input.role)) {
    throw forbidden();
  }
  return db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: input.orderId, tenantId: input.tenantId },
      include: orderInclude(),
    });
    if (!order) throw notFound('Order not found');
    const allowed = ORDER_TRANSITIONS[order.status as OrderStatus] ?? [];
    if (!allowed.includes(input.to)) {
      throw conflict(`Cannot change order from ${order.status} to ${input.to}`);
    }
    const updated = await tx.order.update({
      where: { id: order.id },
      data: { status: input.to },
      include: orderInclude(),
    });
    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: 'ORDER_STATUS_CHANGED',
      entityType: 'ORDER',
      entityId: order.id,
      before: { status: order.status },
      after: { status: input.to },
      reason: input.reason,
      requestId: input.requestId,
    });
    return updated;
  });
}

export async function cancelOrder(input: ActorContext & { orderId: string; reason: string }) {
  return changeOrderStatus({ ...input, to: 'CANCELLED' });
}

export async function findOrderByPublicToken(tenantId: string | null, token: string) {
  const hash = sha256(token);
  const order = await db.order.findUnique({
    where: { publicOrderTokenHash: hash },
    include: { items: true, tableSession: { include: { table: true } } },
  });
  if (!order || (tenantId !== null && order.tenantId !== tenantId)) return null;
  return order;
}
