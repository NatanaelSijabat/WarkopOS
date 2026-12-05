import { Prisma } from '@prisma/client';
import { canVerifyPayment, parseSettings, type Role } from '../config';
import { audit } from '../audit';
import { db, type Tx } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import type { ActorContext } from './orders';
import { getBill } from './billing';

async function balanceInTx(tx: Tx, tenantId: string, sessionId: string): Promise<number> {
  const session = await tx.tableSession.findFirst({
    where: { id: sessionId, tenantId, status: 'OPEN' },
    include: {
      orders: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, adjustmentTotal: true } },
      payments: { where: { status: 'PAID' }, select: { amount: true } },
    },
  });
  if (!session) throw notFound('Open session not found');
  const total = session.orders.reduce((s, o) => s + o.subtotal + o.adjustmentTotal, 0);
  const paid = session.payments.reduce((s, p) => s + p.amount, 0);
  return Math.max(0, total - paid);
}

export interface CreatePaymentInput extends ActorContext {
  sessionId: string;
  method: 'CASH' | 'QRIS_STATIC';
  amountTendered?: number;
  externalReference?: string;
  note?: string;
  idempotencyKey: string;
}

export async function createPayment(input: CreatePaymentInput) {
  const existing = await db.payment.findUnique({
    where: {
      tenantId_idempotencyKey: {
        tenantId: input.tenantId,
        idempotencyKey: input.idempotencyKey,
      },
    },
  });
  if (existing) return { payment: existing, created: false };

  try {
    return await db.$transaction(async (tx) => {
      const duplicate = await tx.payment.findUnique({
        where: {
          tenantId_idempotencyKey: {
            tenantId: input.tenantId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (duplicate) return { payment: duplicate, created: false };

      const pending = await tx.payment.findFirst({
        where: {
          tenantId: input.tenantId,
          tableSessionId: input.sessionId,
          status: 'PENDING_VERIFICATION',
        },
      });
      if (pending) throw conflict('A QRIS payment is already awaiting verification');

      const amount = await balanceInTx(tx, input.tenantId, input.sessionId);
      if (amount <= 0) throw conflict('Bill has no outstanding balance');

      let amountTendered: number | null = null;
      let changeDue: number | null = null;
      if (input.method === 'CASH') {
        if (
          input.amountTendered === undefined ||
          !Number.isInteger(input.amountTendered) ||
          input.amountTendered < amount
        ) {
          throw badRequest('Cash tendered must be an integer amount at least equal to the bill');
        }
        amountTendered = input.amountTendered;
        changeDue = input.amountTendered - amount;
      }

      const isCash = input.method === 'CASH';
      const payment = await tx.payment.create({
        data: {
          tenantId: input.tenantId,
          tableSessionId: input.sessionId,
          method: input.method,
          status: isCash ? 'PAID' : 'PENDING_VERIFICATION',
          amount,
          amountTendered,
          changeDue,
          receivedByUserId: input.actorUserId,
          verifiedByUserId: isCash ? input.actorUserId : null,
          verifiedAt: isCash ? new Date() : null,
          externalReference: input.externalReference?.trim() || null,
          note: input.note?.trim() || null,
          idempotencyKey: input.idempotencyKey,
        },
      });

      await audit(tx, {
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        actorLabel: input.actorLabel,
        action: isCash ? 'PAYMENT_CASH_RECORDED' : 'PAYMENT_QRIS_PENDING',
        entityType: 'PAYMENT',
        entityId: payment.id,
        after: {
          sessionId: payment.tableSessionId,
          method: payment.method,
          amount: payment.amount,
          status: payment.status,
          changeDue: payment.changeDue,
        },
        requestId: input.requestId,
      });
      return { payment, created: true };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const raced = await db.payment.findUnique({
        where: {
          tenantId_idempotencyKey: {
            tenantId: input.tenantId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (raced) return { payment: raced, created: false };
    }
    throw error;
  }
}

export async function verifyPayment(
  input: ActorContext & { paymentId: string; role: Role; reason?: string },
) {
  if (!canVerifyPayment(input.role)) throw forbidden('Only cashier/manager/owner can verify payments');
  return db.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: input.paymentId, tenantId: input.tenantId },
    });
    if (!payment) throw notFound('Payment not found');
    if (payment.status === 'PAID') return { payment, idempotent: true };
    if (payment.status !== 'PENDING_VERIFICATION') {
      throw conflict(`Payment cannot be verified from ${payment.status}`);
    }
    const verified = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: 'PAID',
        verifiedByUserId: input.actorUserId,
        verifiedAt: new Date(),
      },
    });
    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: 'PAYMENT_VERIFIED',
      entityType: 'PAYMENT',
      entityId: payment.id,
      before: { status: payment.status },
      after: { status: 'PAID', amount: payment.amount },
      reason: input.reason,
      requestId: input.requestId,
    });
    return { payment: verified, idempotent: false };
  });
}

export async function rejectPayment(
  input: ActorContext & { paymentId: string; role: Role; reason: string },
) {
  if (!canVerifyPayment(input.role)) throw forbidden();
  return db.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: input.paymentId, tenantId: input.tenantId },
    });
    if (!payment) throw notFound('Payment not found');
    if (payment.status === 'REJECTED' || payment.status === 'PAID') {
      return { payment, idempotent: true };
    }
    if (payment.status !== 'PENDING_VERIFICATION') throw conflict('Payment is not pending');
    const rejected = await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'REJECTED', verifiedByUserId: input.actorUserId, verifiedAt: new Date() },
    });
    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: 'PAYMENT_REJECTED',
      entityType: 'PAYMENT',
      entityId: payment.id,
      before: { status: payment.status },
      after: { status: 'REJECTED' },
      reason: input.reason,
      requestId: input.requestId,
    });
    return { payment: rejected, idempotent: false };
  });
}

export async function qrisInstructions(tenantId: string) {
  const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw notFound('Tenant not found');
  const settings = parseSettings(tenant.settings);
  return {
    merchantName: settings.qrisMerchantName,
    staticPayload: settings.qrisStaticPayload,
    instructions: settings.qrisInstructions,
  };
}

export async function closeSession(
  input: ActorContext & { sessionId: string; role: Role },
) {
  if (!canVerifyPayment(input.role)) throw forbidden();
  return db.$transaction(async (tx) => {
    const tenant = await tx.tenant.findUnique({ where: { id: input.tenantId } });
    const settings = parseSettings(tenant?.settings);
    const balance = await balanceInTx(tx, input.tenantId, input.sessionId);
    if (balance > 0) throw conflict('Bill still has an outstanding balance');
    const session = await tx.tableSession.findFirst({
      where: { id: input.sessionId, tenantId: input.tenantId },
    });
    if (!session || session.status !== 'OPEN') throw notFound('Open session not found');
    if (settings.requireOrderServedBeforeSessionClose) {
      const active = await tx.order.count({
        where: {
          tenantId: input.tenantId,
          tableSessionId: input.sessionId,
          status: { in: ['SUBMITTED', 'ACCEPTED', 'PREPARING', 'READY'] },
        },
      });
      if (active > 0) throw conflict('Orders are still being prepared');
    }
    const closed = await tx.tableSession.update({
      where: { id: session.id },
      data: { status: 'CLOSED', closedAt: new Date(), closedByUserId: input.actorUserId },
    });
    await tx.diningTable.update({
      where: { id: session.tableId },
      data: { status: 'AVAILABLE' },
    });
    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: 'SESSION_CLOSED',
      entityType: 'TABLE_SESSION',
      entityId: session.id,
      before: { status: 'OPEN' },
      after: { status: 'CLOSED' },
      requestId: input.requestId,
    });
    return closed;
  });
}

/** Exposes bill helper for route composition. */
export { getBill };
