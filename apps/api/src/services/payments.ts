import { isPrismaCode } from '../lib/prisma-errors';
import { canVerifyPayment, parseSettings, type Role } from '../config';
import { audit } from '../audit';
import { db, type Tx } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { computeBillTotals, type BillTotals } from '../lib/billing-core';
import { payloadHash } from '../lib/idempotency';
import { lockSessionForUpdate } from '../lib/locking';
import type { ActorContext } from './orders';
import { getBill } from './billing';

async function totalsInTx(
  tx: Tx,
  tenantId: string,
  sessionId: string,
  requireOpen: boolean,
): Promise<{ sessionStatus: string; totals: BillTotals }> {
  const session = await tx.tableSession.findFirst({
    where: { id: sessionId, tenantId },
    include: {
      orders: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, adjustmentTotal: true } },
      payments: { select: { status: true, amount: true } },
    },
  });
  if (!session) throw notFound('Open session not found');
  if (requireOpen && session.status !== 'OPEN') throw conflict('Session is closed');
  return { sessionStatus: session.status, totals: computeBillTotals(session.orders, session.payments) };
}

export interface CreatePaymentInput extends ActorContext {
  sessionId: string;
  method: 'CASH' | 'QRIS_STATIC';
  amountTendered?: number;
  externalReference?: string;
  note?: string;
  idempotencyKey: string;
}

function paymentPayload(input: CreatePaymentInput) {
  return {
    sessionId: input.sessionId,
    method: input.method,
    amountTendered: input.amountTendered ?? null,
    externalReference: input.externalReference ?? null,
    note: input.note ?? null,
  };
}

export async function createPayment(input: CreatePaymentInput) {
  const hash = payloadHash(paymentPayload(input));
  const existing = await db.payment.findUnique({
    where: {
      tenantId_idempotencyKey: {
        tenantId: input.tenantId,
        idempotencyKey: input.idempotencyKey,
      },
    },
  });
  if (existing) {
    if (existing.idempotencyPayloadHash && existing.idempotencyPayloadHash !== hash) {
      throw conflict('Idempotency key was reused with a different payment payload');
    }
    return { payment: existing, created: false };
  }

  try {
    return await db.$transaction(async (tx) => {
      // Canonical order: session lock first, then re-read all dependent rows.
      await lockSessionForUpdate(tx, input.tenantId, input.sessionId, 'createPayment');

      const activeShift = await tx.shift.findFirst({
        where: { tenantId: input.tenantId, status: 'OPEN' },
      });
      if (!activeShift) throw conflict('No active shift; ask the owner to open one');

      const duplicate = await tx.payment.findUnique({
        where: {
          tenantId_idempotencyKey: {
            tenantId: input.tenantId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (duplicate) {
        if (duplicate.idempotencyPayloadHash && duplicate.idempotencyPayloadHash !== hash) {
          throw conflict('Idempotency key was reused with a different payment payload');
        }
        return { payment: duplicate, created: false };
      }

      const pending = await tx.payment.findFirst({
        where: {
          tenantId: input.tenantId,
          tableSessionId: input.sessionId,
          status: 'PENDING_VERIFICATION',
        },
      });
      if (pending) throw conflict('A QRIS payment is already awaiting verification');

      const { totals } = await totalsInTx(tx, input.tenantId, input.sessionId, true);
      if (totals.overage > 0) throw conflict('Bill has an overpayment that requires an audited refund');
      const amount = totals.balance;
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
          idempotencyPayloadHash: hash,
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
    if (isPrismaCode(error, 'P2002')) {
      const raced = await db.payment.findUnique({
        where: {
          tenantId_idempotencyKey: {
            tenantId: input.tenantId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (raced) {
        if (raced.idempotencyPayloadHash && raced.idempotencyPayloadHash !== hash) {
          throw conflict('Idempotency key was reused with a different payment payload');
        }
        return { payment: raced, created: false };
      }
    }
    throw error;
  }
}

export async function verifyPayment(
  input: ActorContext & { paymentId: string; role: Role; reason?: string },
) {
  if (!canVerifyPayment(input.role)) throw forbidden('Only cashier/manager/owner can verify payments');
  return db.$transaction(async (tx) => {
    const initial = await tx.payment.findFirst({
      where: { id: input.paymentId, tenantId: input.tenantId },
    });
    if (!initial) throw notFound('Payment not found');

    await lockSessionForUpdate(tx, input.tenantId, initial.tableSessionId, 'verifyPayment');

    // Re-read after locking: another cashier may have verified it concurrently.
    const payment = await tx.payment.findFirst({
      where: { id: input.paymentId, tenantId: input.tenantId },
    });
    if (!payment) throw notFound('Payment not found');
    if (payment.status === 'PAID') return { payment, idempotent: true };
    if (payment.status !== 'PENDING_VERIFICATION') {
      throw conflict(`Payment cannot be verified from ${payment.status}`);
    }

    const { sessionStatus, totals } = await totalsInTx(
      tx,
      input.tenantId,
      payment.tableSessionId,
      false,
    );
    if (sessionStatus !== 'OPEN') throw conflict('Session is closed; payment cannot be verified');
    if (totals.overage > 0 || payment.amount > totals.balance) {
      throw conflict('Bill changed after payment was created; recheck the bill before verifying');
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
      after: { status: 'PAID', amount: payment.amount, balanceAfter: totals.balance - payment.amount },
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
    const initial = await tx.payment.findFirst({
      where: { id: input.paymentId, tenantId: input.tenantId },
    });
    if (!initial) throw notFound('Payment not found');

    await lockSessionForUpdate(tx, input.tenantId, initial.tableSessionId, 'rejectPayment');

    const payment = await tx.payment.findFirst({
      where: { id: input.paymentId, tenantId: input.tenantId },
    });
    if (!payment) throw notFound('Payment not found');
    if (payment.status === 'REJECTED') {
      return { payment, idempotent: true };
    }
    if (payment.status === 'PAID') {
      throw conflict('Payment already verified; an audited refund is required');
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

export async function closeSession(input: ActorContext & { sessionId: string; role: Role }) {
  if (!canVerifyPayment(input.role)) throw forbidden();
  return db.$transaction(async (tx) => {
    await lockSessionForUpdate(tx, input.tenantId, input.sessionId, 'closeSession');
    const tenant = await tx.tenant.findUnique({ where: { id: input.tenantId } });
    const settings = parseSettings(tenant?.settings);
    const { sessionStatus, totals } = await totalsInTx(tx, input.tenantId, input.sessionId, false);
    if (sessionStatus !== 'OPEN') throw notFound('Open session not found');
    if (totals.overage > 0) throw conflict('Bill has an overpayment that requires an audited refund');
    if (totals.balance > 0) throw conflict('Bill still has an outstanding balance');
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
      where: { id: input.sessionId },
      data: { status: 'CLOSED', closedAt: new Date(), closedByUserId: input.actorUserId },
    });
    await tx.diningTable.update({
      where: { id: closed.tableId },
      data: { status: 'AVAILABLE' },
    });
    await audit(tx, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorLabel: input.actorLabel,
      action: 'SESSION_CLOSED',
      entityType: 'TABLE_SESSION',
      entityId: closed.id,
      before: { status: 'OPEN' },
      after: { status: 'CLOSED' },
      requestId: input.requestId,
    });
    return closed;
  });
}

export { getBill };
