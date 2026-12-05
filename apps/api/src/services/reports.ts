import { db } from '../db';
import { businessDateRange } from '../lib/time';

export interface ReportRange {
  from: string;
  to: string;
}

function parseRange(range: ReportRange, cutoffHour: number) {
  return businessDateRange(range.from, range.to, 'Asia/Jakarta', cutoffHour);
}

async function tenantCutoff(tenantId: string): Promise<number> {
  const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { businessDayCutoffHour: true, timezone: true } });
  return tenant?.businessDayCutoffHour ?? 0;
}

/**
 * Collected revenue uses PAID payments verified in the business-date window.
 * Unpaid orders, pending QRIS and cancelled orders never count as collected.
 */
export async function salesReport(tenantId: string, range: ReportRange) {
  const cutoff = await tenantCutoff(tenantId);
  const { start, end } = parseRange(range, cutoff);
  const payments = await db.payment.findMany({
    where: {
      tenantId,
      status: 'PAID',
      verifiedAt: { gte: start, lt: end },
    },
    include: { tableSession: { select: { id: true } } },
  });

  const cash = payments.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.amount, 0);
  const qris = payments.filter((p) => p.method === 'QRIS_STATIC').reduce((s, p) => s + p.amount, 0);
  const collected = cash + qris;
  const paidSessionIds = [...new Set(payments.map((p) => p.tableSessionId))];

  const cancelled = await db.order.findMany({
    where: {
      tenantId,
      status: 'CANCELLED',
      updatedAt: { gte: start, lt: end },
    },
    select: { total: true },
  });
  const refunded = await db.payment.findMany({
    where: {
      tenantId,
      status: 'REFUNDED',
      verifiedAt: { gte: start, lt: end },
    },
    select: { amount: true },
  });
  const voidedTotal = cancelled.reduce((s, o) => s + o.total, 0);
  const refundedTotal = refunded.reduce((s, p) => s + p.amount, 0);

  const paidOrders = paidSessionIds.length
    ? await db.order.findMany({
        where: {
          tenantId,
          tableSessionId: { in: paidSessionIds },
          status: { not: 'CANCELLED' },
        },
        include: { items: true },
      })
    : [];

  const itemTotals = new Map<string, { name: string; quantity: number; revenue: number }>();
  for (const order of paidOrders) {
    for (const item of order.items) {
      const entry = itemTotals.get(item.menuItemId ?? item.itemNameSnapshot) ?? {
        name: item.itemNameSnapshot,
        quantity: 0,
        revenue: 0,
      };
      entry.quantity += item.quantity;
      entry.revenue += item.lineTotal;
      itemTotals.set(item.menuItemId ?? item.itemNameSnapshot, entry);
    }
  }
  const topItems = [...itemTotals.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10);

  const outstandingSessions = await db.tableSession.findMany({
    where: { tenantId, status: 'OPEN' },
    include: {
      orders: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, adjustmentTotal: true } },
      payments: { where: { status: 'PAID' }, select: { amount: true } },
    },
  });
  const outstanding = outstandingSessions.reduce((sum, session) => {
    const total = session.orders.reduce((s, o) => s + o.subtotal + o.adjustmentTotal, 0);
    const paid = session.payments.reduce((s, p) => s + p.amount, 0);
    return sum + Math.max(0, total - paid);
  }, 0);

  return {
    range,
    timezone: 'Asia/Jakarta',
    collected,
    cash,
    qris,
    transactionCount: new Set(payments.map((p) => p.tableSessionId)).size,
    paymentCount: payments.length,
    voidedTotal,
    refundedTotal,
    outstanding,
    topItems,
    note: 'Figures are derived from recorded payments. Unpaid orders are excluded from collected revenue.',
  };
}

export async function menuPerformanceReport(tenantId: string, range: ReportRange) {
  const sales = await salesReport(tenantId, range);
  return { range: sales.range, topItems: sales.topItems };
}

export async function reconciliationReport(tenantId: string) {
  const sessions = await db.tableSession.findMany({
    where: { tenantId, status: 'OPEN' },
    include: {
      orders: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, adjustmentTotal: true } },
      payments: { where: { status: 'PAID' }, select: { amount: true } },
    },
  });
  const billed = sessions.reduce(
    (sum, s) => sum + s.orders.reduce((x, o) => x + o.subtotal + o.adjustmentTotal, 0),
    0,
  );
  const collected = sessions.reduce(
    (sum, s) => sum + s.payments.reduce((x, p) => x + p.amount, 0),
    0,
  );
  return {
    openSessions: sessions.length,
    billedOnOpenSessions: billed,
    collectedOnOpenSessions: collected,
    outstanding: Math.max(0, billed - collected),
  };
}
