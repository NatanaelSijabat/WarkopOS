import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { db } from '../db';
import { jsonBody, query, requireRole, type AppEnv } from '../http';
import { paymentSchema, shiftCloseSchema, shiftOpenSchema, verifySchema } from '../schemas';
import { getBill } from '../services/billing';
import { closeSession, createPayment, qrisInstructions, rejectPayment, verifyPayment } from '../services/payments';
import { closeShift, currentShift, listShifts, openShift } from '../services/shifts';

export const cashierRoutes = new Hono<AppEnv>();

function actor(c: Context<AppEnv>) {
  return {
    tenantId: c.get('tenantId'),
    actorUserId: c.get('userId'),
    actorLabel: c.get('actorLabel'),
    role: c.get('role'),
    requestId: c.get('requestId'),
  };
}

cashierRoutes.get('/bills', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  const sessions = await db.tableSession.findMany({
    where: { tenantId: c.get('tenantId'), status: 'OPEN' },
    include: {
      table: true,
      orders: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, adjustmentTotal: true } },
      payments: { where: { status: 'PAID' }, select: { amount: true } },
    },
    orderBy: { openedAt: 'desc' },
  });
  return c.json({
    bills: sessions.map((session) => {
      const total = session.orders.reduce((s, o) => s + o.subtotal + o.adjustmentTotal, 0);
      const paid = session.payments.reduce((s, p) => s + p.amount, 0);
      return {
        sessionId: session.id,
        table: session.table.displayName || session.table.tableNumber,
        openedAt: session.openedAt.toISOString(),
        total,
        paid,
        balance: Math.max(0, total - paid),
      };
    }),
  });
});

cashierRoutes.get('/bills/:sessionId', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  const bill = await getBill(c.get('tenantId'), c.req.param('sessionId'));
  return c.json({ bill });
});

cashierRoutes.get('/qris', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  return c.json(await qrisInstructions(c.get('tenantId')));
});

cashierRoutes.post('/payments', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  const body = await jsonBody(c, paymentSchema);
  const result = await createPayment({
    ...actor(c),
    sessionId: body.sessionId,
    method: body.method,
    amountTendered: body.amountTendered,
    externalReference: body.externalReference,
    note: body.note,
    idempotencyKey: body.idempotencyKey,
  });
  const bill = await getBill(c.get('tenantId'), body.sessionId);
  return c.json({ payment: result.payment, created: result.created, bill }, 201);
});

cashierRoutes.post('/payments/:id/verify', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  const body = await jsonBody(c, verifySchema);
  const result = await verifyPayment({
    ...actor(c),
    paymentId: c.req.param('id'),
    reason: body.reason,
  });
  return c.json({ payment: result.payment, idempotent: result.idempotent });
});

cashierRoutes.post('/payments/:id/reject', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  const body = await jsonBody(c, verifySchema.extend({ reason: z.string().min(1).max(300) }));
  const result = await rejectPayment({
    ...actor(c),
    paymentId: c.req.param('id'),
    reason: body.reason,
  });
  return c.json({ payment: result.payment, idempotent: result.idempotent });
});

cashierRoutes.get('/payments', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  const { sessionId } = query(c, z.object({ sessionId: z.string().min(1).optional() }));
  const payments = await db.payment.findMany({
    where: {
      tenantId: c.get('tenantId'),
      ...(sessionId ? { tableSessionId: sessionId } : {}),
    },
    include: { tableSession: { include: { table: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return c.json({
    payments: payments.map((p) => ({
      id: p.id,
      method: p.method,
      status: p.status,
      amount: p.amount,
      amountTendered: p.amountTendered,
      changeDue: p.changeDue,
      verifiedAt: p.verifiedAt?.toISOString() ?? null,
      note: p.note,
      table: p.tableSession.table.displayName || p.tableSession.table.tableNumber,
      createdAt: p.createdAt.toISOString(),
    })),
  });
});

cashierRoutes.post('/sessions/:id/close', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  const closed = await closeSession({ ...actor(c), sessionId: c.req.param('id') });
  return c.json({ session: closed });
});

cashierRoutes.get('/shifts/current', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  const shift = await currentShift(c.get('tenantId'));
  return c.json({ shift });
});

cashierRoutes.get('/shifts', async (c) => {
  requireRole(c, ['OWNER', 'MANAGER', 'CASHIER']);
  return c.json({ shifts: await listShifts(c.get('tenantId')) });
});

cashierRoutes.post('/shifts/open', async (c) => {
  requireRole(c, ['OWNER']);
  const body = await jsonBody(c, shiftOpenSchema);
  const result = await openShift({
    ...actor(c),
    openingCash: body.openingCash,
    cashierUserId: body.cashierUserId,
    templateId: body.templateId,
    rosterUserIds: body.rosterUserIds,
    notes: body.notes,
  });
  return c.json(result, 201);
});

cashierRoutes.post('/shifts/:id/close', async (c) => {
  requireRole(c, ['OWNER']);
  const body = await jsonBody(c, shiftCloseSchema);
  const result = await closeShift({
    ...actor(c),
    shiftId: c.req.param('id'),
    closingCash: body.closingCash,
    notes: body.notes,
  });
  return c.json(result);
});
