import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { app, db, json, login, reset, seed, TOKENS, type SeedResult } from './helpers';

let s: SeedResult;

beforeEach(async () => {
  await reset();
  s = await seed();
});

afterAll(async () => {
  await db.$disconnect();
});

function postJson(path: string, body: unknown, cookie?: string) {
  return app.request(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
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
  return json<{ order: { id: string; orderNumber: string; total: number }; statusToken: string }>(response);
}

async function cashierBills(cookie: string) {
  const response = await app.request('/api/cashier/bills', { headers: { cookie } });
  expect(response.status).toBe(200);
  return json<{
    bills: Array<{ sessionId: string; table: string; total: number; paid: number; balance: number }>;
  }>(response);
}

describe('FR-01 / FR-02 — table token and menu availability', () => {
  it('resolves the correct tenant and table from a valid token', async () => {
    const response = await app.request(`/api/public/tables/${TOKENS.tableA}/menu`);
    expect(response.status).toBe(200);
    const body = await json<{ table: { displayName: string }; business: { name: string }; categories: Array<{ items: Array<{ isAvailable: boolean }> }> }>(response);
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
    const sessions = await db.tableSession.count({ where: { tenantId: s.tenantA } });
    const orders = await db.order.count({ where: { tenantId: s.tenantA } });
    expect(sessions).toBe(1);
    expect(orders).toBe(2);
  });

  it('is idempotent for repeated submissions', async () => {
    const first = await placeOrder('test-order-idem-01');
    const second = await placeOrder('test-order-idem-01');
    expect(second.order.id).toBe(first.order.id);
    expect(await db.order.count({ where: { tenantId: s.tenantA } })).toBe(1);
  });
});

describe('FR-05 / FR-06 / FR-07 / FR-08 — state, QRIS, cash, idempotency', () => {
  it('records QRIS as unpaid until an authorized cashier verifies it', async () => {
    const cashier = await login('a-cashier@test.local');
    const waiter = await login('a-waiter@test.local');
    const placed = await placeOrder('test-order-qris-01');
    const bills = await cashierBills(cashier);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;

    const payment = await postJson('/api/cashier/payments', {
      sessionId,
      method: 'QRIS_STATIC',
      idempotencyKey: 'test-pay-qris-001',
    }, cashier);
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

  it('records cash with correct change and rejects overpayment', async () => {
    const cashier = await login('a-cashier@test.local');
    await placeOrder('test-order-cash-01');
    const bills = await cashierBills(cashier);
    const sessionId = bills.bills.find((b) => b.balance > 0)!.sessionId;

    const bad = await postJson('/api/cashier/payments', {
      sessionId, method: 'CASH', amountTendered: 10000, idempotencyKey: 'test-pay-cash-bad',
    }, cashier);
    expect(bad.status).toBe(400);

    const good = await postJson('/api/cashier/payments', {
      sessionId, method: 'CASH', amountTendered: 30000, idempotencyKey: 'test-pay-cash-ok',
    }, cashier);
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
    const bad = await app.request(`/api/staff/orders/${placed.order.id}/status`, {
      method: 'PATCH', headers: { 'content-type': 'application/json', cookie: owner },
      body: JSON.stringify({ status: 'SERVED' }),
    });
    expect(bad.status).toBe(409);
    const good = await app.request(`/api/staff/orders/${placed.order.id}/status`, {
      method: 'PATCH', headers: { 'content-type': 'application/json', cookie: owner },
      body: JSON.stringify({ status: 'ACCEPTED' }),
    });
    expect(good.status).toBe(200);
    const logs = await db.auditLog.findMany({ where: { tenantId: s.tenantA, action: 'ORDER_STATUS_CHANGED' } });
    expect(logs.length).toBe(1);
  });
});

describe('FR-09 / FR-11 — shifts, reports, historical prices', () => {
  it('flags unsettled bills on shift close', async () => {
    const cashier = await login('a-cashier@test.local');
    await postJson('/api/cashier/shifts/open', { openingCash: 100000 }, cashier);
    await placeOrder('test-order-shift-01');
    const response = await postJson('/api/cashier/shifts/open', { openingCash: 100000 }, cashier);
    expect(response.status).toBe(409);

    const shifts = await db.shift.findMany({ where: { tenantId: s.tenantA } });
    const closed = await postJson(`/api/cashier/shifts/${shifts[0]!.id}/close`, { closingCash: 100000 }, cashier);
    expect(closed.status).toBe(200);
    const body = await json<{ shift: { expectedCash: number; variance: number }; summary: { unsettledSessions: Array<{ balance: number }> } }>(closed);
    expect(body.shift.expectedCash).toBe(100000);
    expect(body.shift.variance).toBe(0);
    expect(body.summary.unsettledSessions[0]!.balance).toBe(24000);
  });

  it('does not rewrite historical order prices when the menu price changes', async () => {
    const owner = await login('a-owner@test.local');
    await placeOrder('test-order-history-1');
    const updated = await app.request(`/api/owner/menu-items/${s.itemA}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json', cookie: owner },
      body: JSON.stringify({ price: 20000 }),
    });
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
    await postJson('/api/cashier/payments', {
      sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'test-pay-report-01',
    }, cashier);
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    const response = await app.request(`/api/owner/reports/sales?from=${today}&to=${today}`, {
      headers: { cookie: cashier },
    });
    expect(response.status).toBe(403); // cashier cannot read owner reports
    const owner = await login('a-owner@test.local');
    const report = await app.request(`/api/owner/reports/sales?from=${today}&to=${today}`, {
      headers: { cookie: owner },
    });
    const body = await json<{ collected: number; cash: number; outstanding: number }>(report);
    expect(body.collected).toBe(24000);
    expect(body.cash).toBe(24000);
  });
});

describe('FR-10 — tenant isolation', () => {
  it('denies another tenant’s identifier and hidden menu item', async () => {
    const owner = await login('a-owner@test.local');
    const crossTenant = await app.request(`/api/owner/tables?tenant=${s.tenantB}`, { headers: { cookie: owner } });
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
