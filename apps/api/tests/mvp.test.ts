import { afterAll, afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  app,
  authHeaders,
  db,
  json,
  login,
  nextTestIp,
  reset,
  seed,
  TOKENS,
  type AuthSession,
  type SeedResult,
} from './helpers';
import { businessDateRange } from '../src/lib/time';
import {
  resetTestControls,
  setOrderStatusTransitionVersionOverride,
} from '../src/test-control';
import { clearAllRateLimits } from '../src/lib/access';
import { validateEnv } from '../src/lib/env';

let s: SeedResult;

beforeEach(async () => {
  await reset();
  s = await seed();
});

afterEach(() => {
  resetTestControls();
});

afterAll(async () => {
  await db.$disconnect();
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

async function placeOrder(idempotencyKey: string, itemId = s.itemA, quantity = 2) {
  const response = await postJson(`/api/public/tables/${TOKENS.tableA}/orders`, {
    source: 'CUSTOMER_QR',
    total: 1,
    idempotencyKey,
    items: [{ menuItemId: itemId, quantity }],
  });
  expect(response.status).toBe(201);
  return json<{
    order: { orderNumber: string; status: string; total: number };
    statusToken: string;
  }>(response);
}

async function orderIdByNumber(orderNumber: string): Promise<string> {
  const order = await db.order.findFirst({ where: { tenantId: s.tenantA, orderNumber } });
  if (!order) throw new Error(`Order ${orderNumber} not found`);
  return order.id;
}

async function cashierBills(session: AuthSession) {
  const response = await app.request('/api/cashier/bills', { headers: authHeaders(session) });
  expect(response.status).toBe(200);
  return json<{
    bills: Array<{ sessionId: string; table: string; total: number; paid: number; balance: number }>;
  }>(response);
}

describe('FR-01 / FR-02 — table token and menu availability', () => {
  it('resolves the correct tenant and table from a valid token', async () => {
    const response = await app.request(`/api/public/tables/${TOKENS.tableA}/menu`);
    expect(response.status).toBe(200);
    const body = await json<{
      table: { displayName: string };
      business: { name: string };
      categories: Array<{ items: Array<{ isAvailable: boolean }> }>;
    }>(response);
    expect(body.table.displayName).toBe('Meja 01');
    expect(body.business.name).toBe('Tenant A');
    expect(body.categories[0]!.items.some((item) => !item.isAvailable)).toBe(true);
  });

  it('rejects unknown and revoked tokens without leaking data', async () => {
    expect((await app.request('/api/public/tables/not-a-real-token/menu')).status).toBe(404);
    await db.diningTable.update({ where: { id: s.tableA }, data: { tokenActive: false } });
    expect((await app.request(`/api/public/tables/${TOKENS.tableA}/menu`)).status).toBe(404);
  });
});

describe('FR-03 / FR-04 — authoritative pricing and additional orders', () => {
  it('ignores a client-submitted total and snapshots the server price', async () => {
    const placed = await placeOrder('test-order-total-01');
    expect(placed.order.total).toBe(24000);
    const bills = await cashierBills(await login('a-cashier@test.local'));
    expect(bills.bills.find((b) => b.balance === 24000)).toBeDefined();
  });

  it('rejects unavailable items', async () => {
    const response = await postJson(`/api/public/tables/${TOKENS.tableA}/orders`, {
      source: 'CUSTOMER_QR',
      idempotencyKey: 'test-order-unavailable',
      items: [{ menuItemId: s.unavailableA, quantity: 1 }],
    });
    expect(response.status).toBe(400);
  });

  it('appends an additional order to the same open session', async () => {
    await placeOrder('test-order-first-01');
    await placeOrder('test-order-second01', s.itemA, 1);
    expect(await db.tableSession.count({ where: { tenantId: s.tenantA } })).toBe(1);
    expect(await db.order.count({ where: { tenantId: s.tenantA } })).toBe(2);
  });

  it('is idempotent and retry-safe for repeated submissions', async () => {
    const first = await placeOrder('test-order-idem-01');
    const second = await placeOrder('test-order-idem-01');
    expect(second.order.orderNumber).toBe(first.order.orderNumber);
    expect(second.statusToken).toBe(first.statusToken);
    expect(await db.order.count({ where: { tenantId: s.tenantA } })).toBe(1);
  });

  it('rejects an idempotency key reused with a different payload', async () => {
    await placeOrder('test-order-payload-01');
    const response = await postJson(`/api/public/tables/${TOKENS.tableA}/orders`, {
      source: 'CUSTOMER_QR',
      idempotencyKey: 'test-order-payload-01',
      items: [{ menuItemId: s.itemA, quantity: 1 }],
    });
    expect(response.status).toBe(409);
  });
});

describe('FR-05 / FR-06 / FR-07 / FR-08 — state, QRIS, cash, idempotency', () => {
  it('records QRIS as unpaid until an authorized cashier verifies it', async () => {
    const cashier = await login('a-cashier@test.local');
    const waiter = await login('a-waiter@test.local');
    const placed = await placeOrder('test-order-qris-01');
    const bills = await cashierBills(cashier);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;

    const payment = await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'QRIS_STATIC', idempotencyKey: 'test-pay-qris-001' },
      cashier,
    );
    expect(payment.status).toBe(201);
    const created = await json<{ payment: { id: string; status: string }; bill: { balance: number } }>(payment);
    expect(created.payment.status).toBe('PENDING_VERIFICATION');
    expect(created.bill.balance).toBe(24000);

    const unauthorized = await postJson(`/api/cashier/payments/${created.payment.id}/verify`, {}, waiter);
    expect(unauthorized.status).toBe(403);

    const verified = await postJson(`/api/cashier/payments/${created.payment.id}/verify`, {}, cashier);
    expect((await json<{ payment: { status: string } }>(verified)).payment.status).toBe('PAID');
    const repeated = await postJson(`/api/cashier/payments/${created.payment.id}/verify`, {}, cashier);
    expect((await json<{ idempotent: boolean }>(repeated)).idempotent).toBe(true);
    expect(await db.payment.count({ where: { tenantId: s.tenantA } })).toBe(1);

    const status = await app.request(`/api/public/orders/${placed.statusToken}`);
    expect((await json<{ order: { status: string } }>(status)).order.status).toBe('SUBMITTED');
  });

  it('records cash with correct change and rejects underpayment', async () => {
    const cashier = await login('a-cashier@test.local');
    await placeOrder('test-order-cash-01');
    const bills = await cashierBills(cashier);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;

    const bad = await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'CASH', amountTendered: 10000, idempotencyKey: 'test-pay-cash-bad' },
      cashier,
    );
    expect(bad.status).toBe(400);

    const good = await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'CASH', amountTendered: 30000, idempotencyKey: 'test-pay-cash-ok' },
      cashier,
    );
    const body = await json<{ payment: { status: string; changeDue: number }; bill: { balance: number } }>(good);
    expect(body.payment.status).toBe('PAID');
    expect(body.payment.changeDue).toBe(6000);
    expect(body.bill.balance).toBe(0);

    const closed = await postJson(`/api/cashier/sessions/${sessionId}/close`, {}, cashier);
    expect(closed.status).toBe(200);
    expect((await db.diningTable.findUnique({ where: { id: s.tableA } }))!.status).toBe('AVAILABLE');
  });

  it('validates order state transitions and writes an audit record', async () => {
    const owner = await login('a-owner@test.local');
    const placed = await placeOrder('test-order-state-01');
    const id = await orderIdByNumber(placed.order.orderNumber);
    const bad = await patchJson(`/api/staff/orders/${id}/status`, { status: 'SERVED' }, owner);
    expect(bad.status).toBe(409);
    const good = await patchJson(`/api/staff/orders/${id}/status`, { status: 'ACCEPTED' }, owner);
    expect(good.status).toBe(200);
    const logs = await db.auditLog.findMany({ where: { tenantId: s.tenantA, action: 'ORDER_STATUS_CHANGED' } });
    expect(logs.length).toBe(1);
  });

  it('H-2: blocks cancellation after cash payment', async () => {
    const cashier = await login('a-cashier@test.local');
    const owner = await login('a-owner@test.local');
    const placed = await placeOrder('test-order-cancel-paid');
    const bills = await cashierBills(cashier);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;
    await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'test-pay-cancel-paid' },
      cashier,
    );
    const id = await orderIdByNumber(placed.order.orderNumber);
    const response = await postJson(`/api/staff/orders/${id}/cancel`, { reason: 'test' }, owner);
    expect(response.status).toBe(409);
    expect((await db.order.findUnique({ where: { id } }))!.status).toBe('SUBMITTED');
    expect(await db.payment.count({ where: { tenantId: s.tenantA } })).toBe(1);
  });

  it('H-2: blocks cancellation while a QRIS payment is pending', async () => {
    const cashier = await login('a-cashier@test.local');
    const owner = await login('a-owner@test.local');
    const placed = await placeOrder('test-order-cancel-pending');
    const bills = await cashierBills(cashier);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;
    await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'QRIS_STATIC', idempotencyKey: 'test-pay-cancel-pending' },
      cashier,
    );
    const id = await orderIdByNumber(placed.order.orderNumber);
    const response = await postJson(`/api/staff/orders/${id}/cancel`, { reason: 'test' }, owner);
    expect(response.status).toBe(409);
  });

  it('M-7: refuses verification when the bill changed after QRIS creation', async () => {
    const cashier = await login('a-cashier@test.local');
    await placeOrder('test-order-stale-qris');
    const bills = await cashierBills(cashier);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;
    const created = await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'QRIS_STATIC', idempotencyKey: 'test-pay-stale-qris' },
      cashier,
    );
    const payment = await json<{ payment: { id: string } }>(created);
    // Simulate a stale/unprotected cancellation to exercise the verification guard.
    await db.order.updateMany({ where: { tenantId: s.tenantA, tableSessionId: sessionId }, data: { status: 'CANCELLED' } });
    const verify = await postJson(`/api/cashier/payments/${payment.payment.id}/verify`, {}, cashier);
    expect(verify.status).toBe(409);
    expect((await db.payment.findUnique({ where: { id: payment.payment.id } }))!.status).toBe(
      'PENDING_VERIFICATION',
    );
  });
});

describe('M-8 / L-5 — idempotency payload binding and session hygiene', () => {
  it('rejects a payment idempotency key reused with a different payload', async () => {
    const cashier = await login('a-cashier@test.local');
    await placeOrder('test-payment-payload-order');
    const bills = await cashierBills(cashier);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;
    await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'QRIS_STATIC', idempotencyKey: 'test-payment-payload-01' },
      cashier,
    );
    const raced = await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'test-payment-payload-01' },
      cashier,
    );
    expect(raced.status).toBe(409);
    expect(await db.payment.count({ where: { tenantId: s.tenantA } })).toBe(1);
  });

  it('changes a password and revokes existing sessions', async () => {
    const owner = await login('a-owner@test.local');
    const changed = await postJson(
      '/api/auth/change-password',
      { currentPassword: 'password123', newPassword: 'new-password-123' },
      owner,
    );
    expect(changed.status).toBe(200);
    const ownerUser = await db.user.findUnique({ where: { email: 'a-owner@test.local' } });
    expect(
      await db.auditLog.count({
        where: { tenantId: s.tenantA, action: 'PASSWORD_CHANGED', entityId: ownerUser!.id },
      }),
    ).toBe(1);
    expect((await app.request('/api/auth/me', { headers: authHeaders(owner) })).status).toBe(401);
    expect((await login('a-owner@test.local', 'new-password-123')).cookie).toContain('warkop_session=');
  });
});

describe('M-11 — CSRF negative and positive cases', () => {
  it('rejects unsafe requests without a valid double-submit token and does not mutate data', async () => {
    const session = await login('a-cashier@test.local');
    await placeOrder('test-csrf-order');
    const bills = await cashierBills(session);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;
    const body = { sessionId, method: 'QRIS_STATIC', idempotencyKey: 'test-csrf-payment' };
    const [sessionCookie, csrfCookie] = session.cookie.split('; ');
    const before = await db.payment.count({ where: { tenantId: s.tenantA } });

    const missingCookie = await app.request('/api/cashier/payments', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: sessionCookie!, 'x-csrf-token': session.csrf },
      body: JSON.stringify(body),
    });
    expect(missingCookie.status).toBe(403);

    const missingHeader = await app.request('/api/cashier/payments', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: session.cookie },
      body: JSON.stringify(body),
    });
    expect(missingHeader.status).toBe(403);

    const mismatched = await app.request('/api/cashier/payments', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: `${sessionCookie}; warkop_csrf=wrong-token`,
        'x-csrf-token': session.csrf,
      },
      body: JSON.stringify(body),
    });
    expect(mismatched.status).toBe(403);

    const invalid = await app.request('/api/cashier/payments', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: session.cookie, 'x-csrf-token': '!!!' },
      body: JSON.stringify(body),
    });
    expect(invalid.status).toBe(403);

    expect(await db.payment.count({ where: { tenantId: s.tenantA } })).toBe(before);

    const safeGet = await app.request('/api/cashier/bills', { headers: { cookie: sessionCookie! } });
    expect(safeGet.status).toBe(200);

    const valid = await app.request('/api/cashier/payments', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders(session) },
      body: JSON.stringify(body),
    });
    expect(valid.status).toBe(201);
    expect(await db.payment.count({ where: { tenantId: s.tenantA } })).toBe(before + 1);
    expect(csrfCookie).toContain('warkop_csrf=');
  });
});

describe('M-1 / M-10 — TRUST_PROXY negative cases', () => {
  it('does not trust forwarded headers when TRUST_PROXY=0 and rejects invalid configuration', async () => {
    const original = process.env.TRUST_PROXY;
    try {
      process.env.TRUST_PROXY = '0';
      clearAllRateLimits();
      const blocked: number[] = [];
      for (let i = 0; i < 21; i += 1) {
        const response = await postJson(`/api/public/tables/${TOKENS.tableA}/call-waiter`, {}, undefined);
        if (response.status === 429) blocked.push(i);
      }
      expect(blocked).toEqual([20]);

      process.env.TRUST_PROXY = '1';
      clearAllRateLimits();
      const trustedBlocked: number[] = [];
      for (let i = 0; i < 21; i += 1) {
        const response = await app.request(`/api/public/tables/${TOKENS.tableA}/call-waiter`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${i + 1}` },
          body: '{}',
        });
        if (response.status === 429) trustedBlocked.push(i);
      }
      expect(trustedBlocked).toEqual([]);

      process.env.TRUST_PROXY = 'not-a-number';
      expect(() => validateEnv()).toThrow();
    } finally {
      process.env.TRUST_PROXY = original;
      clearAllRateLimits();
    }
  });
});

describe('H-1 — login abuse protection', () => {
  it('applies backoff with identical errors and no account enumeration', async () => {
    const ip = nextTestIp();
    const attempt = (email: string, password: string) =>
      app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
        body: JSON.stringify({ email, password }),
      });

    const first = await attempt('a-owner@test.local', 'wrong-password');
    expect(first.status).toBe(401);
    const message = (await json<{ error: { message: string } }>(first)).error.message;

    const blocked = await attempt('a-owner@test.local', 'wrong-password');
    expect(blocked.status).toBe(429);

    const unknownIp = nextTestIp();
    const unknown = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': unknownIp },
      body: JSON.stringify({ email: 'nobody@test.local', password: 'wrong-password' }),
    });
    expect(unknown.status).toBe(401);
    expect((await json<{ error: { message: string } }>(unknown)).error.message).toBe(message);
  });

  it('resets the backoff after a successful login', async () => {
    const ip = nextTestIp();
    const attempt = (password: string) =>
      app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
        body: JSON.stringify({ email: 'a-owner@test.local', password }),
      });
    expect((await attempt('wrong-password')).status).toBe(401);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await attempt('password123')).status).toBe(200);
    expect((await attempt('password123')).status).toBe(200);
  });
});

describe('H-3 / M-5 / M-6 — concurrency controls', () => {
  it('creates only one OPEN session for concurrent orders on the same table', async () => {
    const [a, b] = await Promise.all([
      placeOrder('test-concurrent-session-a'),
      placeOrder('test-concurrent-session-b'),
    ]);
    expect(a.statusToken).not.toBe(b.statusToken);
    expect(await db.tableSession.count({ where: { tenantId: s.tenantA, tableId: s.tableA, status: 'OPEN' } })).toBe(1);
  });

  it('allows only one OPEN shift under concurrent opens', async () => {
    const owner = await login('a-owner@test.local');
    await db.shift.deleteMany({ where: { tenantId: s.tenantA } });
    const results = await Promise.all([
      postJson('/api/cashier/shifts/open', { openingCash: 0, cashierUserId: s.cashierA }, owner),
      postJson('/api/cashier/shifts/open', { openingCash: 0, cashierUserId: s.cashierA }, owner),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await db.shift.count({ where: { tenantId: s.tenantA, status: 'OPEN' } })).toBe(1);
  });

  it('allows only one pending payment under concurrent QRIS creation', async () => {
    const cashier = await login('a-cashier@test.local');
    await placeOrder('test-concurrent-payment');
    const bills = await cashierBills(cashier);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;
    const results = await Promise.all([
      postJson('/api/cashier/payments', { sessionId, method: 'QRIS_STATIC', idempotencyKey: 'test-concurrent-pay-a' }, cashier),
      postJson('/api/cashier/payments', { sessionId, method: 'QRIS_STATIC', idempotencyKey: 'test-concurrent-pay-b' }, cashier),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await db.payment.count({ where: { tenantId: s.tenantA } })).toBe(1);
  });

  it('M-6: deterministic same-version race allows exactly one transition', async () => {
    const owner = await login('a-owner@test.local');
    const placed = await placeOrder('test-concurrent-transition');
    const id = await orderIdByNumber(placed.order.orderNumber);
    expect((await patchJson(`/api/staff/orders/${id}/status`, { status: 'ACCEPTED' }, owner)).status).toBe(200);
    expect((await db.order.findUnique({ where: { id } }))!.version).toBe(1);

    // Force both requests to use the version they observed before either write.
    setOrderStatusTransitionVersionOverride(1);

    try {
      const results = await Promise.all([
        patchJson(`/api/staff/orders/${id}/status`, { status: 'PREPARING' }, owner),
        patchJson(`/api/staff/orders/${id}/status`, { status: 'CANCELLED', reason: 'race test' }, owner),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const final = await db.order.findUnique({ where: { id } });
      expect(final!.version).toBe(2);
      expect(['PREPARING', 'CANCELLED']).toContain(final!.status);
      const logs = await db.auditLog.findMany({
        where: { tenantId: s.tenantA, entityType: 'ORDER', action: 'ORDER_STATUS_CHANGED' },
      });
      expect(logs.length).toBe(2);
      const winnerStatus = final!.status;
      expect(
        logs.some((log) => JSON.parse(log.afterSnapshot ?? '{}').status === winnerStatus),
      ).toBe(true);
    } finally {
      setOrderStatusTransitionVersionOverride(null);
    }
  });
});

describe('Test override isolation', () => {
  it('cannot be activated outside the test environment', () => {
    const original = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(() => setOrderStatusTransitionVersionOverride(1)).toThrow();
    } finally {
      if (original === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = original;
    }
  });

  it('leaves no active override after a failed transition and cleanup', async () => {
    const owner = await login('a-owner@test.local');
    const placed = await placeOrder('test-override-cleanup');
    const id = await orderIdByNumber(placed.order.orderNumber);

    let rejected = false;
    setOrderStatusTransitionVersionOverride(999);
    try {
      rejected = (await patchJson(`/api/staff/orders/${id}/status`, { status: 'ACCEPTED' }, owner)).status === 409;
    } finally {
      setOrderStatusTransitionVersionOverride(null);
    }
    expect(rejected).toBe(true);
    expect((await patchJson(`/api/staff/orders/${id}/status`, { status: 'ACCEPTED' }, owner)).status).toBe(200);
  });
});

describe('Concurrent CASH payment regression', () => {
  async function openSessionWithOrder() {
    const cashier = await login('a-cashier@test.local');
    await placeOrder('test-cash-concurrent-order');
    const bills = await cashierBills(cashier);
    return { cashier, sessionId: bills.bills.find((b) => b.balance > 0)!.sessionId };
  }

  async function billState(session: AuthSession, sessionId: string) {
    const response = await app.request(`/api/cashier/bills/${sessionId}`, { headers: authHeaders(session) });
    expect(response.status).toBe(200);
    return (await json<{ bill: { total: number; paid: number; balance: number; overage: number; payments: Array<{ id: string; amount: number }> } }>(response)).bill;
  }

  it('different keys: only one of two concurrent CASH payments is recorded', async () => {
    const { cashier, sessionId } = await openSessionWithOrder();
    const results = await Promise.all([
      postJson('/api/cashier/payments', { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'cash-race-key-a' }, cashier),
      postJson('/api/cashier/payments', { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'cash-race-key-b' }, cashier),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const bill = await billState(cashier, sessionId);
    expect(bill.paid).toBe(24000);
    expect(bill.balance).toBe(0);
    expect(bill.overage).toBe(0);
    expect(bill.payments.length).toBe(1);
    expect(await db.payment.count({ where: { tenantId: s.tenantA } })).toBe(1);
    expect(await db.auditLog.count({ where: { tenantId: s.tenantA, action: 'PAYMENT_CASH_RECORDED' } })).toBe(1);
  });

  it('same key and identical payload: concurrent retries collapse to one payment', async () => {
    const { cashier, sessionId } = await openSessionWithOrder();
    const body = { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'cash-race-same-key' };
    const results = await Promise.all([
      postJson('/api/cashier/payments', body, cashier),
      postJson('/api/cashier/payments', body, cashier),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 201]);
    const ids = await Promise.all(results.map(async (r) => (await json<{ payment: { id: string } }>(r)).payment.id));
    expect(ids[0]).toBe(ids[1]);
    const bill = await billState(cashier, sessionId);
    expect(bill.payments.length).toBe(1);
    expect(bill.paid).toBe(24000);
    expect(await db.auditLog.count({ where: { tenantId: s.tenantA, action: 'PAYMENT_CASH_RECORDED' } })).toBe(1);
  });

  it('same key with different payload: conflicting retry is rejected', async () => {
    const { cashier, sessionId } = await openSessionWithOrder();
    await postJson('/api/cashier/payments', { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'cash-race-diff-key' }, cashier);
    const raced = await postJson('/api/cashier/payments', { sessionId, method: 'CASH', amountTendered: 30000, idempotencyKey: 'cash-race-diff-key' }, cashier);
    expect(raced.status).toBe(409);
    const bill = await billState(cashier, sessionId);
    expect(bill.payments.length).toBe(1);
    expect(bill.paid).toBe(24000);
    expect(bill.balance).toBe(0);
  });

  it('two requests at the exact balance boundary never produce negative balance or duplicate collection', async () => {
    const { cashier, sessionId } = await openSessionWithOrder();
    const results = await Promise.all([
      postJson('/api/cashier/payments', { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'cash-boundary-ok' }, cashier),
      postJson('/api/cashier/payments', { sessionId, method: 'CASH', amountTendered: 23999, idempotencyKey: 'cash-boundary-short' }, cashier),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses[0]).toBe(201);
    expect([400, 409]).toContain(statuses[1]);
    const bill = await billState(cashier, sessionId);
    expect(bill.total).toBe(24000);
    expect(bill.paid).toBe(24000);
    expect(bill.balance).toBe(0);
    expect(bill.overage).toBe(0);
    for (const payment of bill.payments) expect(payment.amount).toBeLessThanOrEqual(bill.total);
    expect(await db.auditLog.count({ where: { tenantId: s.tenantA, action: 'PAYMENT_CASH_RECORDED' } })).toBe(1);
  });
});

describe('H-4 — tenant timezone', () => {
  it('computes business date boundaries in the requested timezone', () => {
    const jakarta = businessDateRange('2026-01-01', '2026-01-01', 'Asia/Jakarta');
    const utc = businessDateRange('2026-01-01', '2026-01-01', 'UTC');
    expect(jakarta.start.toISOString()).toBe('2025-12-31T17:00:00.000Z');
    expect(utc.start.toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('uses the tenant timezone for sales report boundaries', async () => {
    const owner = await login('a-owner@test.local');
    await patchJson('/api/owner/settings', { timezone: 'UTC' }, owner);
    await placeOrder('test-timezone-report');
    const bills = await cashierBills(owner);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;
    await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'test-timezone-pay' },
      owner,
    );
    await db.payment.updateMany({
      where: { tenantId: s.tenantA },
      data: { verifiedAt: new Date('2026-01-01T23:30:00.000Z') },
    });
    const report = await app.request('/api/owner/reports/sales?from=2026-01-01&to=2026-01-01', {
      headers: authHeaders(owner),
    });
    const body = await json<{ timezone: string; collected: number }>(report);
    expect(body.timezone).toBe('UTC');
    expect(body.collected).toBe(24000);
  });
});

describe('FR-09 / FR-11 — shifts, reports, historical prices', () => {
  it('flags unsettled bills on shift close', async () => {
    const owner = await login('a-owner@test.local');
    await db.shift.deleteMany({ where: { tenantId: s.tenantA } });
    await postJson('/api/cashier/shifts/open', { openingCash: 100000, cashierUserId: s.cashierA }, owner);
    await placeOrder('test-order-shift-01');
    const response = await postJson('/api/cashier/shifts/open', { openingCash: 100000, cashierUserId: s.cashierA }, owner);
    expect(response.status).toBe(409);

    const shifts = await db.shift.findMany({ where: { tenantId: s.tenantA } });
    const closed = await postJson(`/api/cashier/shifts/${shifts[0]!.id}/close`, { closingCash: 100000 }, owner);
    expect(closed.status).toBe(200);
    const body = await json<{
      shift: { expectedCash: number; variance: number };
      summary: { unsettledSessions: Array<{ balance: number }> };
    }>(closed);
    expect(body.shift.expectedCash).toBe(100000);
    expect(body.shift.variance).toBe(0);
    expect(body.summary.unsettledSessions[0]!.balance).toBe(24000);
  });

  it('does not rewrite historical order prices when the menu price changes', async () => {
    const owner = await login('a-owner@test.local');
    await placeOrder('test-order-history-1');
    const updated = await patchJson(`/api/owner/menu-items/${s.itemA}`, { price: 20000 }, owner);
    expect(updated.status).toBe(200);
    const item = await db.orderItem.findFirst({ where: { tenantId: s.tenantA } });
    expect(item!.unitPriceSnapshot).toBe(12000);
    const bills = await cashierBills(owner);
    expect(bills.bills[0]!.total).toBe(24000);
  });

  it('reconciles reported collected revenue with the payment ledger', async () => {
    const cashier = await login('a-cashier@test.local');
    await placeOrder('test-order-report-01');
    const bills = await cashierBills(cashier);
    const sessionId = bills.bills[0]!.sessionId;
    await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'test-pay-report-01' },
      cashier,
    );
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    const forbidden = await app.request(`/api/owner/reports/sales?from=${today}&to=${today}`, {
      headers: authHeaders(cashier),
    });
    expect(forbidden.status).toBe(403);
    const owner = await login('a-owner@test.local');
    const report = await app.request(`/api/owner/reports/sales?from=${today}&to=${today}`, {
      headers: authHeaders(owner),
    });
    const body = await json<{ collected: number; cash: number; outstanding: number }>(report);
    expect(body.collected).toBe(24000);
    expect(body.cash).toBe(24000);
  });
});

describe('M-3 / M-4 — least privilege and administrative auditability', () => {
  it('denies non-cashier roles access to financial read endpoints', async () => {
    const kitchen = await login('a-kitchen@test.local');
    const waiter = await login('a-waiter@test.local');
    expect((await app.request('/api/cashier/bills', { headers: authHeaders(kitchen) })).status).toBe(403);
    expect((await app.request('/api/cashier/payments', { headers: authHeaders(waiter) })).status).toBe(403);
    expect((await app.request('/api/staff/sessions/any/bill', { headers: authHeaders(kitchen) })).status).toBe(403);
  });

  it('records an audit entry for atomic administrative menu changes', async () => {
    const owner = await login('a-owner@test.local');
    await patchJson(`/api/owner/menu-items/${s.itemA}`, { price: 15000 }, owner);
    const logs = await db.auditLog.findMany({
      where: { tenantId: s.tenantA, action: 'MENU_ITEM_UPDATED', entityId: s.itemA },
    });
    expect(logs.length).toBe(1);
    expect(JSON.parse(logs[0]!.afterSnapshot ?? '{}')).toMatchObject({ price: 15000 });
  });
});

describe('FR-10 — tenant isolation', () => {
  it('denies another tenant’s identifier and hidden menu item', async () => {
    const owner = await login('a-owner@test.local');
    const crossTenant = await app.request(`/api/owner/tables?tenant=${s.tenantB}`, {
      headers: authHeaders(owner),
    });
    expect(crossTenant.status).toBe(403);

    const response = await postJson(`/api/public/tables/${TOKENS.tableA}/orders`, {
      source: 'CUSTOMER_QR',
      idempotencyKey: 'test-order-crosstenant',
      items: [{ menuItemId: s.itemB, quantity: 1 }],
    });
    expect(response.status).toBe(400);
    expect(await db.order.count({ where: { tenantId: s.tenantB } })).toBe(0);
  });

  it('never exposes tenant B data through tenant A’s public token', async () => {
    const response = await app.request(`/api/public/tables/${TOKENS.tableA}/menu`);
    const text = await response.text();
    expect(text).not.toContain('Kopi B');
    expect(text).not.toContain(s.tenantB);
  });
});
