import { db } from '../db';
import { notFound } from '../lib/errors';

/** Server-authoritative bill for a table session. Cancelled orders are excluded. */
export async function getBill(tenantId: string, sessionId: string) {
  const session = await db.tableSession.findFirst({
    where: { id: sessionId, tenantId },
    include: {
      table: true,
      orders: {
        where: { status: { not: 'CANCELLED' } },
        include: { items: true },
        orderBy: { createdAt: 'asc' },
      },
      payments: { orderBy: { createdAt: 'asc' } },
    },
  });
  if (!session) throw notFound('Session not found');

  const total = session.orders.reduce((sum, order) => sum + order.subtotal + order.adjustmentTotal, 0);
  const paid = session.payments
    .filter((p) => p.status === 'PAID')
    .reduce((sum, p) => sum + p.amount, 0);
  const pending = session.payments
    .filter((p) => p.status === 'PENDING_VERIFICATION')
    .reduce((sum, p) => sum + p.amount, 0);
  const balance = Math.max(0, total - paid);

  return {
    sessionId: session.id,
    sessionStatus: session.status,
    table: {
      id: session.table.id,
      tableNumber: session.table.tableNumber,
      displayName: session.table.displayName,
    },
    openedAt: session.openedAt.toISOString(),
    closedAt: session.closedAt?.toISOString() ?? null,
    orders: session.orders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      source: order.source,
      notes: order.notes,
      createdAt: order.createdAt.toISOString(),
      subtotal: order.subtotal,
      adjustmentTotal: order.adjustmentTotal,
      total: order.subtotal + order.adjustmentTotal,
      items: order.items.map((item) => ({
        id: item.id,
        name: item.itemNameSnapshot,
        quantity: item.quantity,
        unitPrice: item.unitPriceSnapshot,
        notes: item.notes,
        lineTotal: item.lineTotal,
      })),
    })),
    payments: session.payments.map((payment) => ({
      id: payment.id,
      method: payment.method,
      status: payment.status,
      amount: payment.amount,
      amountTendered: payment.amountTendered,
      changeDue: payment.changeDue,
      verifiedAt: payment.verifiedAt?.toISOString() ?? null,
      note: payment.note,
      createdAt: payment.createdAt.toISOString(),
    })),
    total,
    paid,
    pending,
    balance,
  };
}

export type Bill = Awaited<ReturnType<typeof getBill>>;
