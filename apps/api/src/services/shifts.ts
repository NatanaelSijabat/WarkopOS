import { isPrismaCode } from '../lib/prisma-errors';
import { audit } from '../audit';
import { db, type Tx } from '../db';
import { computeBillTotals } from '../lib/billing-core';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import type { Role } from '../config';
import type { ActorContext } from './orders';

async function unsettledSessions(tx: Tx, tenantId: string) {
  const sessions = await tx.tableSession.findMany({
    where: { tenantId, status: 'OPEN' },
    include: {
      orders: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, adjustmentTotal: true } },
      payments: { where: { status: 'PAID' }, select: { amount: true } },
      table: { select: { displayName: true, tableNumber: true } },
    },
  });
  return sessions
    .map((session) => {
      const { balance } = computeBillTotals(
        session.orders,
        session.payments.map((payment) => ({ status: 'PAID', amount: payment.amount })),
      );
      return {
        sessionId: session.id,
        table: session.table.displayName || session.table.tableNumber,
        balance,
      };
    })
    .filter((session) => session.balance > 0);
}

export async function openShift(input: ActorContext & { openingCash: number; role: Role }) {
  if (!['OWNER', 'MANAGER', 'CASHIER'].includes(input.role)) throw forbidden('Role cannot open a shift');
  if (!Number.isInteger(input.openingCash) || input.openingCash < 0) {
    throw badRequest('Opening cash must be a non-negative integer');
  }
  return db.$transaction(async (tx) => {
    const open = await tx.shift.findFirst({ where: { tenantId: input.tenantId, status: 'OPEN' } });
    if (open) throw conflict('A shift is already open');
    let shift: Awaited<ReturnType<typeof tx.shift.create>>;
    try {
      shift = await tx.shift.create({
        data: {
          tenantId: input.tenantId,
          cashierUserId: input.actorUserId ?? '',
          status: 'OPEN',
          openingCash: input.openingCash,
        },
      });
    } catch (error) {
      if (isPrismaCode(error, 'P2002')) {
        throw conflict('A shift is already open');
      }
      throw error;
    }
    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: 'SHIFT_OPENED',
      entityType: 'SHIFT',
      entityId: shift.id,
      after: { openingCash: shift.openingCash },
      requestId: input.requestId,
    });
    return shift;
  });
}

export async function closeShift(
  input: ActorContext & {
    shiftId: string;
    closingCash: number;
    notes?: string;
    role: Role;
  },
) {
  if (!Number.isInteger(input.closingCash) || input.closingCash < 0) {
    throw badRequest('Closing cash must be a non-negative integer');
  }
  return db.$transaction(async (tx) => {
    const shift = await tx.shift.findFirst({
      where: { id: input.shiftId, tenantId: input.tenantId, status: 'OPEN' },
    });
    if (!shift) throw notFound('Open shift not found');

    const cashPayments = await tx.payment.findMany({
      where: {
        tenantId: input.tenantId,
        method: 'CASH',
        status: 'PAID',
        verifiedAt: { gte: shift.openedAt },
      },
      select: { amount: true },
    });
    const qrisPayments = await tx.payment.findMany({
      where: {
        tenantId: input.tenantId,
        method: 'QRIS_STATIC',
        status: 'PAID',
        verifiedAt: { gte: shift.openedAt },
      },
      select: { amount: true },
    });
    const cashTotal = cashPayments.reduce((s, p) => s + p.amount, 0);
    const qrisTotal = qrisPayments.reduce((s, p) => s + p.amount, 0);
    const expectedCash = shift.openingCash + cashTotal;
    const unsettled = await unsettledSessions(tx, input.tenantId);
    const summary = {
      cashSales: cashTotal,
      qrisSales: qrisTotal,
      totalCollected: cashTotal + qrisTotal,
      unsettledSessions: unsettled,
    };
    const updated = await tx.shift.updateMany({
      where: { id: shift.id, tenantId: input.tenantId, status: 'OPEN' },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        closingCash: input.closingCash,
        expectedCash,
        variance: input.closingCash - expectedCash,
        notes: input.notes?.trim() || null,
        summary: JSON.stringify(summary),
      },
    });
    if (updated.count !== 1) throw conflict('Shift was closed concurrently');
    const closed = await tx.shift.findUniqueOrThrow({ where: { id: shift.id } });
    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: 'SHIFT_CLOSED',
      entityType: 'SHIFT',
      entityId: shift.id,
      before: { status: 'OPEN' },
      after: {
        status: 'CLOSED',
        expectedCash,
        closingCash: input.closingCash,
        variance: input.closingCash - expectedCash,
        unsettledCount: unsettled.length,
      },
      requestId: input.requestId,
    });
    return { shift: closed, summary };
  });
}

export async function currentShift(tenantId: string) {
  return db.shift.findFirst({
    where: { tenantId, status: 'OPEN' },
    orderBy: { openedAt: 'desc' },
  });
}

export async function listShifts(tenantId: string) {
  return db.shift.findMany({
    where: { tenantId },
    orderBy: { openedAt: 'desc' },
    take: 100,
  });
}
