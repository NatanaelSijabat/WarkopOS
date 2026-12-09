import { db } from '../db';
import { businessDateRange } from '../lib/time';
import { computeBillTotals } from '../lib/billing-core';

export interface ReportRange {
  from: string;
  to: string;
}

async function tenantTimeContext(tenantId: string): Promise<{ timezone: string; cutoffHour: number }> {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { businessDayCutoffHour: true, timezone: true },
  });
  return { timezone: tenant?.timezone ?? 'Asia/Jakarta', cutoffHour: tenant?.businessDayCutoffHour ?? 0 };
}

/**
 * Collected revenue uses PAID payments verified in the business-date window.
 * Unpaid orders, pending QRIS and cancelled orders never count as collected.
 */
export async function salesReport(tenantId: string, range: ReportRange) {
  const { timezone, cutoffHour } = await tenantTimeContext(tenantId);
  const { start, end } = businessDateRange(range.from, range.to, timezone, cutoffHour);
  const payments = await db.payment.findMany({
    where: { tenantId, status: 'PAID', verifiedAt: { gte: start, lt: end } },
    include: { tableSession: { select: { id: true } } },
  });

  const cash = payments.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.amount, 0);
  const qris = payments.filter((p) => p.method === 'QRIS_STATIC').reduce((s, p) => s + p.amount, 0);
  const collected = cash + qris;
  const paidSessionIds = [...new Set(payments.map((p) => p.tableSessionId))];

  const cancelled = await db.order.findMany({
    where: { tenantId, status: 'CANCELLED', updatedAt: { gte: start, lt: end } },
    select: { total: true },
  });
  const refunded = await db.payment.findMany({
    where: { tenantId, status: 'REFUNDED', verifiedAt: { gte: start, lt: end } },
    select: { amount: true },
  });
  const voidedTotal = cancelled.reduce((s, o) => s + o.total, 0);
  const refundedTotal = refunded.reduce((s, p) => s + p.amount, 0);

  const paidOrders = paidSessionIds.length
    ? await db.order.findMany({
        where: { tenantId, tableSessionId: { in: paidSessionIds }, status: { not: 'CANCELLED' } },
        include: { items: true },
      })
    : [];

  const itemTotals = new Map<string, { name: string; quantity: number; revenue: number }>();
  for (const order of paidOrders) {
    for (const item of order.items) {
      const key = item.menuItemId ?? item.itemNameSnapshot;
      const entry = itemTotals.get(key) ?? { name: item.itemNameSnapshot, quantity: 0, revenue: 0 };
      entry.quantity += item.quantity;
      entry.revenue += item.lineTotal;
      itemTotals.set(key, entry);
    }
  }
  const topItems = [...itemTotals.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10);

  const outstandingSessions = await db.tableSession.findMany({
    where: { tenantId, status: 'OPEN' },
    include: {
      orders: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, adjustmentTotal: true } },
      payments: { select: { status: true, amount: true } },
    },
  });
  const outstanding = outstandingSessions.reduce(
    (sum, session) => sum + computeBillTotals(session.orders, session.payments).balance,
    0,
  );

  return {
    range,
    timezone,
    collected,
    cash,
    qris,
    transactionCount: payments.length,
    paidSessionCount: paidSessionIds.length,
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
  return { range: sales.range, timezone: sales.timezone, topItems: sales.topItems };
}

export async function reconciliationReport(tenantId: string) {
  const sessions = await db.tableSession.findMany({
    where: { tenantId, status: 'OPEN' },
    include: {
      orders: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, adjustmentTotal: true } },
      payments: { select: { status: true, amount: true } },
    },
  });
  const billed = sessions.reduce(
    (sum, s) => sum + s.orders.reduce((x, o) => x + o.subtotal + o.adjustmentTotal, 0),
    0,
  );
  const collected = sessions.reduce(
    (sum, s) => sum + s.payments.filter((p) => p.status === 'PAID').reduce((x, p) => x + p.amount, 0),
    0,
  );
  return {
    openSessions: sessions.length,
    billedOnOpenSessions: billed,
    collectedOnOpenSessions: collected,
    outstanding: Math.max(0, billed - collected),
  };
}
