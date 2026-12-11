import { beforeEach, describe, expect, it } from 'bun:test';
import {
  app,
  authHeaders,
  db,
  json,
  login,
  reset,
  seed,
  TOKENS,
  type AuthSession,
  type SeedResult,
} from './helpers';
import { sortMembershipsDeterministically } from '../src/http';

let s: SeedResult;

beforeEach(async () => {
  await reset();
  s = await seed();
});

function postJson(path: string, body: unknown, session?: AuthSession) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(session ? authHeaders(session) : {}) },
    body: JSON.stringify(body),
  });
}

function patchJson(path: string, body: unknown, session: AuthSession) {
  return app.request(path, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', ...authHeaders(session) },
    body: JSON.stringify(body),
  });
}

async function placeOrder(idempotencyKey: string) {
  const response = await postJson(`/api/public/tables/${TOKENS.tableA}/orders`, {
    source: 'CUSTOMER_QR',
    idempotencyKey,
    items: [{ menuItemId: s.itemA, quantity: 2 }],
  });
  expect(response.status).toBe(201);
  return json<{ order: { orderNumber: string }; statusToken: string }>(response);
}

async function openSessionId(cashier: AuthSession): Promise<string> {
  const response = await app.request('/api/cashier/bills', { headers: authHeaders(cashier) });
  expect(response.status).toBe(200);
  const body = await json<{ bills: Array<{ sessionId: string; balance: number }> }>(response);
  const bill = body.bills.find((item) => item.balance > 0) ?? body.bills[0];
  if (!bill) throw new Error('No open bill');
  return bill.sessionId;
}

describe('MEDIUM: rejecting a paid payment', () => {
  it('returns 409 for PAID payments and keeps repeated REJECTED idempotent', async () => {
    const cashier = await login('a-cashier@test.local');
    await placeOrder('medium-order-reject-paid');
    const sessionId = await openSessionId(cashier);

    const created = await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'QRIS_STATIC', idempotencyKey: 'medium-pay-reject-paid' },
      cashier,
    );
    expect(created.status).toBe(201);
    const payment = await json<{ payment: { id: string } }>(created);

    const verified = await postJson(`/api/cashier/payments/${payment.payment.id}/verify`, {}, cashier);
    expect(verified.status).toBe(200);

    const rejectedPaid = await postJson(
      `/api/cashier/payments/${payment.payment.id}/reject`,
      { reason: 'too late' },
      cashier,
    );
    expect(rejectedPaid.status).toBe(409);
    expect((await db.payment.findUnique({ where: { id: payment.payment.id } }))!.status).toBe('PAID');
    expect(await db.auditLog.count({ where: { tenantId: s.tenantA, action: 'PAYMENT_REJECTED' } })).toBe(0);

    await placeOrder('medium-order-reject-pending');
    const secondSessionId = await openSessionId(cashier);
    const secondCreated = await postJson(
      '/api/cashier/payments',
      { sessionId: secondSessionId, method: 'QRIS_STATIC', idempotencyKey: 'medium-pay-reject-pending' },
      cashier,
    );
    expect(secondCreated.status).toBe(201);
    const secondPayment = await json<{ payment: { id: string } }>(secondCreated);
    const firstReject = await postJson(
      `/api/cashier/payments/${secondPayment.payment.id}/reject`,
      { reason: 'not found' },
      cashier,
    );
    expect(firstReject.status).toBe(200);
    expect((await json<{ idempotent: boolean }>(firstReject)).idempotent).toBe(false);
    const repeatedReject = await postJson(
      `/api/cashier/payments/${secondPayment.payment.id}/reject`,
      { reason: 'not found' },
      cashier,
    );
    expect(repeatedReject.status).toBe(200);
    expect((await json<{ idempotent: boolean }>(repeatedReject)).idempotent).toBe(true);
  });
});

describe('MEDIUM: cancellation reason', () => {
  it('requires a reason when cancelling through the status endpoint', async () => {
    const owner = await login('a-owner@test.local');
    const placed = await placeOrder('medium-order-cancel-reason');
    const order = await db.order.findFirst({ where: { tenantId: s.tenantA, orderNumber: placed.order.orderNumber } });
    if (!order) throw new Error('Order not found');

    const withoutReason = await patchJson(`/api/staff/orders/${order.id}/status`, { status: 'CANCELLED' }, owner);
    expect(withoutReason.status).toBe(400);
    expect((await db.order.findUnique({ where: { id: order.id } }))!.status).toBe('SUBMITTED');

    const withReason = await patchJson(
      `/api/staff/orders/${order.id}/status`,
      { status: 'CANCELLED', reason: 'customer changed mind' },
      owner,
    );
    expect(withReason.status).toBe(200);
    expect((await db.order.findUnique({ where: { id: order.id } }))!.status).toBe('CANCELLED');
    const log = await db.auditLog.findFirst({
      where: { tenantId: s.tenantA, action: 'ORDER_STATUS_CHANGED', entityId: order.id },
    });
    expect(log?.reason).toBe('customer changed mind');
  });
});

describe('MEDIUM: concurrent shift close', () => {
  it('allows exactly one close to succeed and writes one audit row', async () => {
    const owner = await login('a-owner@test.local');
    await db.shift.deleteMany({ where: { tenantId: s.tenantA } });
    const opened = await postJson(
      '/api/cashier/shifts/open',
      { openingCash: 100000, cashierUserId: s.cashierA },
      owner,
    );
    expect(opened.status).toBe(201);
    const shift = (await json<{ shift: { id: string } }>(opened)).shift;

    const results = await Promise.all([
      postJson(`/api/cashier/shifts/${shift.id}/close`, { closingCash: 100000 }, owner),
      postJson(`/api/cashier/shifts/${shift.id}/close`, { closingCash: 99000 }, owner),
    ]);
    const statuses = results.map((result) => result.status).sort((a, b) => a - b);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.some((status) => status === 409 || status === 404)).toBe(true);
    expect(await db.auditLog.count({ where: { tenantId: s.tenantA, action: 'SHIFT_CLOSED' } })).toBe(1);
    expect((await db.shift.findUnique({ where: { id: shift.id } }))!.status).toBe('CLOSED');
  });
});

describe('MEDIUM: public rate limits are scoped per capability token', () => {
  it('throttles repeated hits to one order token without blocking other tokens', async () => {
    const token = 'medium-rate-token-aaaaaaaaaaaaaaaa';
    let lastStatus = 0;
    for (let i = 0; i < 121; i += 1) {
      const response = await app.request(`/api/public/orders/${token}`);
      lastStatus = response.status;
      if (i < 120) expect(response.status).toBe(404);
    }
    expect(lastStatus).toBe(429);

    for (let i = 0; i < 40; i += 1) {
      const response = await app.request(`/api/public/orders/medium-rate-distinct-${i}-aaaaaaaaaaaa`);
      expect(response.status).toBe(404);
    }
  }, 30_000);
});

describe('MEDIUM: deterministic primary membership', () => {
  it('sorts by membership creation time, then tenant id', () => {
    const sorted = sortMembershipsDeterministically([
      { tenantId: 'tenant-c', createdAt: new Date('2026-01-02T00:00:00.000Z') },
      { tenantId: 'tenant-b', createdAt: new Date('2026-01-01T00:00:00.000Z') },
      { tenantId: 'tenant-a', createdAt: new Date('2026-01-01T00:00:00.000Z') },
    ]);
    expect(sorted.map((membership) => membership.tenantId)).toEqual(['tenant-a', 'tenant-b', 'tenant-c']);
  });
});

describe('LOW: not-found status codes', () => {
  it('returns 404 for unknown orders and waiter calls', async () => {
    const owner = await login('a-owner@test.local');
    const order = await app.request('/api/staff/orders/does-not-exist', { headers: authHeaders(owner) });
    expect(order.status).toBe(404);

    const waiter = await login('a-waiter@test.local');
    const call = await postJson('/api/staff/waiter-calls/does-not-exist/ack', {}, waiter);
    expect(call.status).toBe(404);
  });
});
