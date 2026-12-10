import { randomUUID } from 'node:crypto';
import { isPrismaCode } from '../lib/prisma-errors';
import type { Role } from '../config';
import { ORDER_TRANSITIONS, type OrderStatus } from '../config';
import { audit } from '../audit';
import { db } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { sha256 } from '../lib/crypto';
import { orderStatusToken, payloadHash } from '../lib/idempotency';
import { lockSessionForUpdate } from '../lib/locking';
import { getOrderVersionOverride } from '../test-control';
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

function orderPayload(input: CreateOrderInput) {
  return {
    sessionId: input.sessionId ?? null,
    tableId: input.tableId ?? null,
    source: input.source,
    notes: input.notes ?? null,
    items: [...input.items]
      .map((line) => ({
        menuItemId: line.menuItemId,
        quantity: line.quantity,
        notes: line.notes ?? null,
      }))
      .sort((a, b) => a.menuItemId.localeCompare(b.menuItemId)),
  };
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
  const hash = payloadHash(orderPayload(input));

  const existing = await db.order.findUnique({
    where: {
      tenantId_idempotencyKey: {
        tenantId: input.tenantId,
        idempotencyKey: input.idempotencyKey,
      },
    },
    include: orderInclude(),
  });
  if (existing) {
    if (existing.idempotencyPayloadHash && existing.idempotencyPayloadHash !== hash) {
      throw conflict('Idempotency key was reused with a different order payload');
    }
    return {
      order: existing,
      created: false,
      statusToken: orderStatusToken(input.tenantId, existing.id, input.idempotencyKey),
    };
  }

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
      if (duplicate) {
        if (duplicate.idempotencyPayloadHash && duplicate.idempotencyPayloadHash !== hash) {
          throw conflict('Idempotency key was reused with a different order payload');
        }
        return {
          order: duplicate,
          created: false,
          statusToken: orderStatusToken(input.tenantId, duplicate.id, input.idempotencyKey),
        };
      }

      let sessionId = input.sessionId ?? null;
      if (!sessionId) {
        if (!input.tableId) throw badRequest('A table or session is required');
        const table = await tx.diningTable.findFirst({
          where: { id: input.tableId, tenantId: input.tenantId },
        });
        if (!table || !table.tokenActive) throw notFound('Table not found');
        sessionId = await resolveOpenSession(
          tx,
          input.tenantId,
          table.id,
          input.actorUserId,
          'createOrder',
        );
      } else {
        const initial = await tx.tableSession.findFirst({
          where: { id: sessionId, tenantId: input.tenantId },
        });
        if (!initial) throw notFound('Open session not found');
        await lockSessionForUpdate(tx, input.tenantId, sessionId, 'createOrder');
        const confirmed = await tx.tableSession.findFirst({
          where: { id: sessionId, tenantId: input.tenantId, status: 'OPEN' },
        });
        if (!confirmed) throw conflict('Table session is no longer open');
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
          // tenantId/orderId are derived from the parent order via the composite relation.
          menuItemId: item.id,
          itemNameSnapshot: item.name,
          unitPriceSnapshot: item.price,
          quantity: line.quantity,
          notes: line.notes?.trim() || null,
          lineTotal,
          station: item.station,
        };
      });

      const orderId = randomUUID();
      const statusToken = orderStatusToken(input.tenantId, orderId, input.idempotencyKey);
      const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}-${statusToken.slice(0, 4).toUpperCase()}`;
      const order = await tx.order.create({
        data: {
          id: orderId,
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
          publicOrderTokenHash: sha256(statusToken),
          idempotencyKey: input.idempotencyKey,
          idempotencyPayloadHash: hash,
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

      return { order, created: true, statusToken };
    });
    return result;
  } catch (error) {
    if (isPrismaCode(error, 'P2002')) {
      const raced = await db.order.findUnique({
        where: {
          tenantId_idempotencyKey: {
            tenantId: input.tenantId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: orderInclude(),
      });
      if (raced) {
        if (raced.idempotencyPayloadHash && raced.idempotencyPayloadHash !== hash) {
          throw conflict('Idempotency key was reused with a different order payload');
        }
        return {
          order: raced,
          created: false,
          statusToken: orderStatusToken(input.tenantId, raced.id, input.idempotencyKey),
        };
      }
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
    const initial = await tx.order.findFirst({
      where: { id: input.orderId, tenantId: input.tenantId },
      include: orderInclude(),
    });
    if (!initial) throw notFound('Order not found');

    // Same canonical order as payments: lock the session row before reading or
    // mutating dependent order/payment state.
    await lockSessionForUpdate(tx, input.tenantId, initial.tableSessionId, 'orderStatus');

    const order = await tx.order.findFirst({
      where: { id: input.orderId, tenantId: input.tenantId },
      include: orderInclude(),
    });
    if (!order) throw notFound('Order not found');
    const allowed = ORDER_TRANSITIONS[order.status as OrderStatus] ?? [];
    if (!allowed.includes(input.to)) {
      throw conflict(`Cannot change order from ${order.status} to ${input.to}`);
    }

    if (input.to === 'CANCELLED') {
      if (!input.reason?.trim()) {
        throw badRequest('Cancellation reason is required');
      }
      const recordedPayments = await tx.payment.count({
        where: {
          tenantId: input.tenantId,
          tableSessionId: order.tableSessionId,
          status: { in: ['PAID', 'PENDING_VERIFICATION'] },
        },
      });
      if (recordedPayments > 0) {
        throw conflict('Cannot cancel an order with recorded or pending payments; an audited refund flow is required');
      }
    }

    const expectedVersion = getOrderVersionOverride() ?? order.version;
    const changed = await tx.order.updateMany({
      where: {
        id: order.id,
        tenantId: input.tenantId,
        status: order.status,
        version: expectedVersion,
      },
      data: { status: input.to, version: { increment: 1 } },
    });
    if (changed.count !== 1) throw conflict('Order changed concurrently; retry with fresh state');

    const updated = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: orderInclude(),
    });
    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: 'ORDER_STATUS_CHANGED',
      entityType: 'ORDER',
      entityId: order.id,
      before: { status: order.status, version: order.version },
      after: { status: input.to, version: updated.version },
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
