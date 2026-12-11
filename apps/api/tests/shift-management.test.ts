import { beforeEach, describe, expect, it } from 'bun:test';
import { app, authHeaders, db, json, login, reset, seed, TOKENS, type AuthSession, type SeedResult } from './helpers';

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

async function placeOrder(key: string) {
  const response = await postJson(`/api/public/tables/${TOKENS.tableA}/orders`, {
    source: 'CUSTOMER_QR',
    idempotencyKey: key,
    items: [{ menuItemId: s.itemA, quantity: 2 }],
  });
  expect(response.status).toBe(201);
}

async function openBill(session: AuthSession): Promise<string> {
  const response = await app.request('/api/cashier/bills', { headers: authHeaders(session) });
  expect(response.status).toBe(200);
  const body = await json<{ bills: Array<{ sessionId: string }> }>(response);
  const bill = body.bills.find((item) => item.sessionId);
  if (!bill) throw new Error('No open bill');
  return bill.sessionId;
}

describe('Shift ownership rules', () => {
  it('allows only the owner to open and close a shift', async () => {
    const owner = await login('a-owner@test.local');
    const cashier = await login('a-cashier@test.local');
    await db.shift.deleteMany({ where: { tenantId: s.tenantA } });

    const deniedOpen = await postJson('/api/cashier/shifts/open', { openingCash: 0, cashierUserId: s.cashierA }, cashier);
    expect(deniedOpen.status).toBe(403);

    const opened = await postJson('/api/cashier/shifts/open', { openingCash: 0, cashierUserId: s.cashierA }, owner);
    expect(opened.status).toBe(201);
    const shift = (await json<{ shift: { id: string } }>(opened)).shift;

    const deniedClose = await postJson(`/api/cashier/shifts/${shift.id}/close`, { closingCash: 0 }, cashier);
    expect(deniedClose.status).toBe(403);
    const closed = await postJson(`/api/cashier/shifts/${shift.id}/close`, { closingCash: 0 }, owner);
    expect(closed.status).toBe(200);
    expect((await db.shift.findUnique({ where: { id: shift.id } }))!.closedByUserId).toBe(s.ownerA);
  });
});

describe('Payment requires an active shift', () => {
  it('rejects payments and records nothing when no shift is open', async () => {
    const cashier = await login('a-cashier@test.local');
    await db.shift.deleteMany({ where: { tenantId: s.tenantA } });
    await placeOrder('test-no-shift-order');
    const sessionId = await openBill(cashier);

    const response = await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'test-no-shift-pay' },
      cashier,
    );
    expect(response.status).toBe(409);
    expect(await db.payment.count({ where: { tenantId: s.tenantA } })).toBe(0);
  });
});

describe('Shift templates and roster', () => {
  it('only owner manages templates and opening a shift snapshots the roster', async () => {
    const owner = await login('a-owner@test.local');
    const cashier = await login('a-cashier@test.local');
    const waiter = await db.tenantMembership.findFirst({ where: { tenantId: s.tenantA, role: 'WAITER' } });
    if (!waiter) throw new Error('Waiter membership not found');

    const denied = await postJson('/api/owner/shift-templates', {
      name: 'Pagi', startMinute: 420, endMinute: 900, assignments: [],
    }, cashier);
    expect(denied.status).toBe(403);

    const created = await postJson('/api/owner/shift-templates', {
      name: 'Pagi',
      startMinute: 420,
      endMinute: 900,
      daysMask: 127,
      assignments: [
        { userId: s.cashierA, roleSnapshot: 'CASHIER' },
        { userId: waiter.userId, roleSnapshot: 'WAITER' },
      ],
    }, owner);
    expect(created.status).toBe(201);
    const template = (await json<{ template: { id: string } }>(created)).template;

    await db.shift.deleteMany({ where: { tenantId: s.tenantA } });
    const opened = await postJson('/api/cashier/shifts/open', {
      openingCash: 100000,
      cashierUserId: s.cashierA,
      templateId: template.id,
    }, owner);
    expect(opened.status).toBe(201);
    const shift = (await json<{ shift: { id: string } }>(opened)).shift;

    const roster = await db.shiftRoster.findMany({ where: { tenantId: s.tenantA, shiftId: shift.id } });
    expect(roster).toHaveLength(2);
    expect(roster.map((entry) => entry.roleSnapshot).sort()).toEqual(['CASHIER', 'WAITER']);
    const audit = await db.auditLog.findFirst({ where: { tenantId: s.tenantA, action: 'SHIFT_OPENED' } });
    expect(audit?.actorUserId).toBe(s.ownerA);
    const after = JSON.parse(audit?.afterSnapshot ?? '{}');
    expect(after.roster).toHaveLength(2);

    const updated = await patchJson(`/api/owner/shift-templates/${template.id}`, { name: 'Pagi Update' }, owner);
    expect(updated.status).toBe(200);
    expect((await json<{ template: { name: string } }>(updated)).template.name).toBe('Pagi Update');
  });
});

describe('Shift reconciliation', () => {
  it('computes expected cash from all cash payments and lists unsettled bills', async () => {
    const owner = await login('a-owner@test.local');
    const cashier = await login('a-cashier@test.local');
    await db.shift.deleteMany({ where: { tenantId: s.tenantA } });
    const opened = await postJson('/api/cashier/shifts/open', { openingCash: 100000, cashierUserId: s.cashierA }, owner);
    expect(opened.status).toBe(201);
    const shift = (await json<{ shift: { id: string } }>(opened)).shift;

    await placeOrder('test-shift-recon-order');
    const sessionId = await openBill(cashier);
    const paid = await postJson(
      '/api/cashier/payments',
      { sessionId, method: 'CASH', amountTendered: 24000, idempotencyKey: 'test-shift-recon-pay' },
      cashier,
    );
    expect(paid.status).toBe(201);

    const closed = await postJson(`/api/cashier/shifts/${shift.id}/close`, { closingCash: 124000 }, owner);
    expect(closed.status).toBe(200);
    const body = await json<{
      shift: { expectedCash: number; variance: number };
      summary: { cashSales: number; unsettledSessions: Array<{ balance: number }> };
    }>(closed);
    expect(body.shift.expectedCash).toBe(124000);
    expect(body.shift.variance).toBe(0);
    expect(body.summary.cashSales).toBe(24000);
    expect(body.summary.unsettledSessions).toHaveLength(0);

    await postJson('/api/cashier/shifts/open', { openingCash: 0, cashierUserId: s.cashierA }, owner);
    await placeOrder('test-shift-handover-order');
    const handoverShift = await db.shift.findFirst({ where: { tenantId: s.tenantA, status: 'OPEN' } });
    if (!handoverShift) throw new Error('No open shift');
    const closedAgain = await postJson(`/api/cashier/shifts/${handoverShift.id}/close`, { closingCash: 0 }, owner);
    const handover = await json<{ summary: { unsettledSessions: Array<{ balance: number }> } }>(closedAgain);
    expect(handover.summary.unsettledSessions[0]!.balance).toBe(24000);
  });
});
