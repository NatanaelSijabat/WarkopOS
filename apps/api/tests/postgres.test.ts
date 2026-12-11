import { afterAll, afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { assertDatabaseTargetAllowed } from '../../../scripts/db-safety.mjs';
import { assertDisposable, parsePgUrl } from '../../../scripts/docker-pg.mjs';
import { hashPassword, sha256 } from '../src/lib/crypto';
import { DEFAULT_SETTINGS } from '../src/config';
import { clearAllRateLimits } from '../src/lib/access';

const enabled = process.env.WARKOP_PG_VALIDATION === '1';
const describePG = enabled ? describe : describe.skip;

// This suite deletes every row via resetPgData(). Refuse any target that is not
// an explicitly allow-listed disposable PostgreSQL database before the Prisma
// client and app are imported.
if (enabled) {
  assertDatabaseTargetAllowed('PostgreSQL validation tests');
  const credential = parsePgUrl(process.env.DATABASE_URL ?? '');
  assertDisposable(credential.database);
}

const { db } = await import('../src/db');
const { app } = await import('../src/index');
const {
  resetTestControls,
  setOrderStatusTransitionVersionOverride,
  setSessionLockTestHook,
} = await import('../src/test-control');

const TABLE_TOKEN = 'pg-validation-table-token-01';
const TABLE_TOKEN_B = 'pg-validation-table-token-02';
let tenantId = '';
let tableId = '';
let itemId = '';
let sessionId = '';

interface Session {
  cookie: string;
  csrf: string;
}

function headers(session: Session) {
  return { cookie: session.cookie, 'x-csrf-token': session.csrf };
}

async function resetPgData() {
  await db.auditLog.deleteMany();
  await db.waiterCall.deleteMany();
  await db.payment.deleteMany();
  await db.orderItem.deleteMany();
  await db.order.deleteMany();
  await db.tableSession.deleteMany();
  await db.menuItem.deleteMany();
  await db.menuCategory.deleteMany();
  await db.diningTable.deleteMany();
  await db.shift.deleteMany();
  await db.authSession.deleteMany();
  await db.tenantMembership.deleteMany();
  await db.user.deleteMany();
  await db.tenant.deleteMany();
}

async function seedPgData() {
  const tenant = await db.tenant.create({
    data: {
      name: 'PG Validation',
      slug: `pg-validation-${Date.now()}`,
      settings: JSON.stringify(DEFAULT_SETTINGS),
    },
  });
  tenantId = tenant.id;
  const passwordHash = await hashPassword('password123');
  const owner = await db.user.create({ data: { email: `pg-owner-${Date.now()}@test.local`, name: 'PG Owner', passwordHash } });
  const cashier = await db.user.create({ data: { email: `pg-cashier-${Date.now()}@test.local`, name: 'PG Cashier', passwordHash } });
  await db.tenantMembership.createMany({
    data: [
      { tenantId, userId: owner.id, displayName: 'PG Owner', role: 'OWNER' },
      { tenantId, userId: cashier.id, displayName: 'PG Cashier', role: 'CASHIER' },
    ],
  });
  // Payments require an OPEN shift per tenant (services/payments.ts).
  await db.shift.create({
    data: { tenantId, cashierUserId: cashier.id, openedByUserId: owner.id, status: 'OPEN', openingCash: 0 },
  });
  const table = await db.diningTable.create({
    data: { tenantId, tableNumber: '01', displayName: 'PG Meja 01', publicTokenHash: sha256(TABLE_TOKEN) },
  });
  tableId = table.id;
  const category = await db.menuCategory.create({ data: { tenantId, name: 'Kopi' } });
  const item = await db.menuItem.create({ data: { tenantId, categoryId: category.id, name: 'Kopi Susu', price: 12000 } });
  itemId = item.id;
}

async function seedSecondTenant() {
  const tenant = await db.tenant.create({
    data: {
      name: 'PG Validation B',
      slug: `pg-validation-b-${Date.now()}`,
      settings: JSON.stringify(DEFAULT_SETTINGS),
    },
  });
  const passwordHash = await hashPassword('password123');
  const owner = await db.user.create({
    data: { email: `pg2-owner-${Date.now()}@test.local`, name: 'PG Owner B', passwordHash },
  });
  await db.tenantMembership.create({
    data: { tenantId: tenant.id, userId: owner.id, role: 'OWNER' },
  });
  // Tenant B payments likewise require its own OPEN shift.
  await db.shift.create({
    data: { tenantId: tenant.id, cashierUserId: owner.id, openedByUserId: owner.id, status: 'OPEN', openingCash: 0 },
  });
  await db.diningTable.create({
    data: {
      tenantId: tenant.id,
      tableNumber: '01',
      displayName: 'PG Meja B01',
      publicTokenHash: sha256(TABLE_TOKEN_B),
    },
  });
  const category = await db.menuCategory.create({ data: { tenantId: tenant.id, name: 'Kopi' } });
  await db.menuItem.create({
    data: { tenantId: tenant.id, categoryId: category.id, name: 'Kopi B', price: 10000 },
  });
  return tenant.id;
}

async function loginPg(emailPrefix: string): Promise<Session> {
  const user = await db.user.findFirst({ where: { email: { startsWith: emailPrefix } } });
  if (!user) throw new Error(`Missing ${emailPrefix} user`);
  const response = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.10' },
    body: JSON.stringify({ email: user.email, password: 'password123' }),
  });
  if (response.status !== 200) throw new Error(`Login failed: ${await response.text()}`);
  const cookies = (response.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
  const sessionCookie = cookies.find((value) => value.startsWith('warkop_session='));
  const csrfCookie = cookies.find((value) => value.startsWith('warkop_csrf='));
  if (!sessionCookie || !csrfCookie) throw new Error('Missing cookies');
  return {
    cookie: `${sessionCookie.split(';')[0]}; ${csrfCookie.split(';')[0]}`,
    csrf: csrfCookie.split(';')[0]!.slice('warkop_csrf='.length),
  };
}

async function placeOrder(key: string, token = TABLE_TOKEN, menuItemId = itemId) {
  const response = await app.request(`/api/public/tables/${token}/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      source: 'CUSTOMER_QR',
      idempotencyKey: key,
      items: [{ menuItemId, quantity: 2 }],
    }),
  });
  expect(response.status).toBe(201);
  return response.json() as Promise<{ order: { orderNumber: string } }>;
}

async function openBill(session: Session) {
  const response = await app.request('/api/cashier/bills', { headers: headers(session) });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { bills: Array<{ sessionId: string; balance: number }> };
  sessionId = body.bills.find((bill) => bill.balance > 0)!.sessionId;
  return sessionId;
}

function postJson(path: string, body: unknown, session: Session) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers(session) },
    body: JSON.stringify(body),
  });
}

function patchJson(path: string, body: unknown, session: Session) {
  return app.request(path, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', ...headers(session) },
    body: JSON.stringify(body),
  });
}

describePG('PostgreSQL runtime validation', () => {
  beforeEach(async () => {
    clearAllRateLimits();
    await resetPgData();
    await seedPgData();
  });

  afterEach(() => {
    resetTestControls();
  });

  afterAll(async () => {
    resetTestControls();
    await db.$disconnect();
  });

  it('concurrent CASH payments with different keys: one winner, one conflict', async () => {
    const cashier = await loginPg('pg-cashier-');
    await placeOrder('pg-cash-diff-order');
    const sid = await openBill(cashier);
    const [a, b] = await Promise.all([
      postJson('/api/cashier/payments', { sessionId: sid, method: 'CASH', amountTendered: 24000, idempotencyKey: 'pg-cash-diff-a' }, cashier),
      postJson('/api/cashier/payments', { sessionId: sid, method: 'CASH', amountTendered: 24000, idempotencyKey: 'pg-cash-diff-b' }, cashier),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const payments = await db.payment.findMany({ where: { tenantId } });
    expect(payments.length).toBe(1);
    expect(payments[0]!.amount).toBe(24000);
    expect(await db.auditLog.count({ where: { tenantId, action: 'PAYMENT_CASH_RECORDED' } })).toBe(1);
  });

  it('concurrent CASH payments with same key and payload collapse to one payment', async () => {
    const cashier = await loginPg('pg-cashier-');
    await placeOrder('pg-cash-same-order');
    const sid = await openBill(cashier);
    const body = { sessionId: sid, method: 'CASH', amountTendered: 24000, idempotencyKey: 'pg-cash-same-key' };
    const [a, b] = await Promise.all([
      postJson('/api/cashier/payments', body, cashier),
      postJson('/api/cashier/payments', body, cashier),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 201]);
    const pa = (await a.json()) as { payment: { id: string } };
    const pb = (await b.json()) as { payment: { id: string } };
    expect(pa.payment.id).toBe(pb.payment.id);
    expect(await db.payment.count({ where: { tenantId } })).toBe(1);
    expect(await db.auditLog.count({ where: { tenantId, action: 'PAYMENT_CASH_RECORDED' } })).toBe(1);
  });

  it('same idempotency key with different payload is rejected', async () => {
    const cashier = await loginPg('pg-cashier-');
    await placeOrder('pg-cash-payload-order');
    const sid = await openBill(cashier);
    await postJson('/api/cashier/payments', { sessionId: sid, method: 'CASH', amountTendered: 24000, idempotencyKey: 'pg-cash-payload-key' }, cashier);
    const raced = await postJson('/api/cashier/payments', { sessionId: sid, method: 'CASH', amountTendered: 30000, idempotencyKey: 'pg-cash-payload-key' }, cashier);
    expect(raced.status).toBe(409);
    expect(await db.payment.count({ where: { tenantId } })).toBe(1);
  });

  it('concurrent QRIS verification produces one authoritative PAID record', async () => {
    const cashier = await loginPg('pg-cashier-');
    await placeOrder('pg-qris-order');
    const sid = await openBill(cashier);
    const created = await postJson('/api/cashier/payments', { sessionId: sid, method: 'QRIS_STATIC', idempotencyKey: 'pg-qris-key' }, cashier);
    const { payment } = (await created.json()) as { payment: { id: string; status: string } };
    expect(payment.status).toBe('PENDING_VERIFICATION');
    const [a, b] = await Promise.all([
      postJson(`/api/cashier/payments/${payment.id}/verify`, {}, cashier),
      postJson(`/api/cashier/payments/${payment.id}/verify`, {}, cashier),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 200]);
    const stored = await db.payment.findUnique({ where: { id: payment.id } });
    expect(stored!.status).toBe('PAID');
    expect(await db.auditLog.count({ where: { tenantId, action: 'PAYMENT_VERIFIED', entityId: payment.id } })).toBe(1);
  });

  it('exact payment boundary never overcollects', async () => {
    const cashier = await loginPg('pg-cashier-');
    await placeOrder('pg-boundary-order');
    const sid = await openBill(cashier);
    const [a, b] = await Promise.all([
      postJson('/api/cashier/payments', { sessionId: sid, method: 'CASH', amountTendered: 24000, idempotencyKey: 'pg-boundary-ok' }, cashier),
      postJson('/api/cashier/payments', { sessionId: sid, method: 'CASH', amountTendered: 23999, idempotencyKey: 'pg-boundary-short' }, cashier),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(201);
    expect([400, 409]).toContain(statuses[1]);
    const payments = await db.payment.findMany({ where: { tenantId } });
    expect(payments.length).toBe(1);
    expect(payments[0]!.amount).toBe(24000);
  });

  it('concurrent cancellation and payment leave a consistent state', async () => {
    const owner = await loginPg('pg-owner-');
    const cashier = await loginPg('pg-cashier-');
    const placed = await placeOrder('pg-cancel-race-order');
    const sid = await openBill(cashier);
    const order = await db.order.findFirst({ where: { tenantId, orderNumber: placed.order.orderNumber } });
    const [cancel, pay] = await Promise.all([
      postJson(`/api/staff/orders/${order!.id}/cancel`, { reason: 'pg race' }, owner),
      postJson('/api/cashier/payments', { sessionId: sid, method: 'CASH', amountTendered: 24000, idempotencyKey: 'pg-cancel-race-pay' }, cashier),
    ]);
    const finalOrder = await db.order.findUnique({ where: { id: order!.id } });
    const payments = await db.payment.findMany({ where: { tenantId } });
    if (payments.length > 0) {
      expect(pay.status).toBe(201);
      expect(finalOrder!.status).not.toBe('CANCELLED');
    } else {
      expect(pay.status).toBe(409);
      expect(cancel.status).toBe(200);
    }
  });

  async function forcedCancelPaymentRace(first: 'cancel' | 'payment') {
    const owner = await loginPg('pg-owner-');
    const cashier = await loginPg('pg-cashier-');
    const placed = await placeOrder(`pg-lock-${first}-order`);
    const sid = await openBill(cashier);
    const order = await db.order.findFirst({ where: { tenantId, orderNumber: placed.order.orderNumber } });

    const firstOperation = first === 'cancel' ? 'orderStatus' : 'createPayment';
    let signalLock!: () => void;
    const lockAcquired = new Promise<void>((resolve) => {
      signalLock = resolve;
    });
    let releaseLock!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    let observed = '';
    setSessionLockTestHook(async (_sessionId, operation) => {
      if (operation === firstOperation) {
        observed = operation;
        signalLock();
        await gate;
      }
    });

    try {
      const firstRequest = () =>
        first === 'cancel'
          ? postJson(`/api/staff/orders/${order!.id}/cancel`, { reason: `lock ${first}` }, owner)
          : postJson('/api/cashier/payments', { sessionId: sid, method: 'CASH', amountTendered: 24000, idempotencyKey: `pg-lock-${first}-pay` }, cashier);
      const secondRequest = () =>
        first === 'cancel'
          ? postJson('/api/cashier/payments', { sessionId: sid, method: 'CASH', amountTendered: 24000, idempotencyKey: `pg-lock-${first}-pay` }, cashier)
          : postJson(`/api/staff/orders/${order!.id}/cancel`, { reason: `lock ${first}` }, owner);

      const firstPromise = firstRequest();
      await lockAcquired;
      const secondPromise = secondRequest();
      await new Promise((resolve) => setTimeout(resolve, 100));
      releaseLock();
      const [a, b] = await Promise.all([firstPromise, secondPromise]);
      const finalOrder = await db.order.findUnique({ where: { id: order!.id } });
      const payments = await db.payment.findMany({ where: { tenantId } });
      return { observed, a, b, finalOrder, payments };
    } finally {
      releaseLock();
      setSessionLockTestHook(null);
    }
  }

  it('forced cancellation-first race leaves CANCELLED order with no payment', async () => {
    const result = await forcedCancelPaymentRace('cancel');
    expect(result.observed).toBe('orderStatus');
    expect(result.a.status).toBe(200);
    expect(result.b.status).toBe(409);
    expect(result.finalOrder!.status).toBe('CANCELLED');
    expect(result.payments.length).toBe(0);
    expect(await db.auditLog.count({ where: { tenantId, action: 'PAYMENT_CASH_RECORDED' } })).toBe(0);
  });

  it('forced payment-first race leaves PAID order that is not CANCELLED', async () => {
    const result = await forcedCancelPaymentRace('payment');
    expect(result.observed).toBe('createPayment');
    expect(result.a.status).toBe(201);
    expect(result.b.status).toBe(409);
    expect(result.finalOrder!.status).not.toBe('CANCELLED');
    expect(result.payments.length).toBe(1);
    expect(await db.auditLog.count({ where: { tenantId, action: 'PAYMENT_CASH_RECORDED' } })).toBe(1);
  });

  async function forcedCreateCloseRace(first: 'create' | 'close') {
    const owner = await loginPg('pg-owner-');
    await placeOrder(`pg-create-close-${first}-order`);
    const sid = await openBill(owner);
    await postJson(
      '/api/cashier/payments',
      { sessionId: sid, method: 'CASH', amountTendered: 24000, idempotencyKey: `pg-create-close-${first}-pay` },
      owner,
    );

    const firstOperation = first === 'create' ? 'createOrder' : 'closeSession';
    let signalLock!: () => void;
    const lockAcquired = new Promise<void>((resolve) => { signalLock = resolve; });
    let releaseLock!: () => void;
    const gate = new Promise<void>((resolve) => { releaseLock = resolve; });
    let observed = '';
    setSessionLockTestHook(async (_sessionId, operation) => {
      if (operation === firstOperation) {
        observed = operation;
        signalLock();
        await gate;
      }
    });

    try {
      const createOrderRequest = () =>
        postJson(
          '/api/staff/orders',
          {
            sessionId: sid,
            source: 'WAITER',
            idempotencyKey: `pg-create-close-${first}-new-order`,
            items: [{ menuItemId: itemId, quantity: 1 }],
          },
          owner,
        );
      const closeRequest = () => postJson(`/api/cashier/sessions/${sid}/close`, {}, owner);
      const firstPromise = first === 'create' ? createOrderRequest() : closeRequest();
      await lockAcquired;
      const secondPromise = first === 'create' ? closeRequest() : createOrderRequest();
      await new Promise((resolve) => setTimeout(resolve, 100));
      releaseLock();
      const [a, b] = await Promise.all([firstPromise, secondPromise]);
      const session = await db.tableSession.findUnique({ where: { id: sid } });
      const orders = await db.order.findMany({ where: { tenantId, tableSessionId: sid } });
      return { observed, a, b, session, orders };
    } finally {
      releaseLock();
      resetTestControls();
    }
  }

  it('forced createOrder-first race keeps session OPEN with both orders', async () => {
    const result = await forcedCreateCloseRace('create');
    expect(result.observed).toBe('createOrder');
    expect(result.a.status).toBe(201);
    expect(result.b.status).toBe(409);
    expect(result.session!.status).toBe('OPEN');
    expect(result.orders.length).toBe(2);
  });

  it('forced closeSession-first race rejects the later order and keeps session CLOSED', async () => {
    const result = await forcedCreateCloseRace('close');
    expect(result.observed).toBe('closeSession');
    expect(result.a.status).toBe(200);
    expect(result.b.status).toBe(409);
    expect(result.session!.status).toBe('CLOSED');
    expect(result.orders.length).toBe(1);
  });

  it('idempotency conflict handling returns the original payment without duplicate or schema change', async () => {
    const owner = await loginPg('pg-owner-');
    await placeOrder('pg-idem-handling-order');
    const sid = await openBill(owner);
    const key = 'pg-idem-handling-key';
    const payload = { sessionId: sid, method: 'CASH', amountTendered: 24000, idempotencyKey: key };
    const first = await postJson('/api/cashier/payments', payload, owner);
    expect(first.status).toBe(201);
    const original = (await first.json()) as { payment: { id: string } };
    const retry = await postJson('/api/cashier/payments', payload, owner);
    expect(retry.status).toBe(201);
    const repeated = (await retry.json()) as { payment: { id: string } };
    expect(repeated.payment.id).toBe(original.payment.id);
    const conflict = await postJson(
      '/api/cashier/payments',
      { ...payload, amountTendered: 30000 },
      owner,
    );
    expect(conflict.status).toBe(409);
    expect(await db.payment.count({ where: { tenantId, idempotencyKey: key } })).toBe(1);
    expect(await db.auditLog.count({ where: { tenantId, action: 'PAYMENT_CASH_RECORDED' } })).toBe(1);
  });

  it('the same idempotency key in another tenant creates an isolated payment', async () => {
    const tenantBId = await seedSecondTenant();
    const itemB = await db.menuItem.findFirst({ where: { tenantId: tenantBId } });
    expect(itemB).not.toBeNull();
    const ownerB = await loginPg('pg2-owner-');
    await placeOrder('pg-tenant-b-order', TABLE_TOKEN_B, itemB!.id);
    const billB = await app.request('/api/cashier/bills', { headers: headers(ownerB) });
    const sidB = ((await billB.json()) as { bills: Array<{ sessionId: string }> }).bills[0]!.sessionId;

    const ownerA = await loginPg('pg-owner-');
    await placeOrder('pg-tenant-a-order');
    const sidA = await openBill(ownerA);
    const key = 'pg-shared-idempotency-key';
    await postJson(
      '/api/cashier/payments',
      { sessionId: sidA, method: 'CASH', amountTendered: 24000, idempotencyKey: key },
      ownerA,
    );
    const result = await postJson(
      '/api/cashier/payments',
      { sessionId: sidB, method: 'CASH', amountTendered: 20000, idempotencyKey: key },
      ownerB,
    );
    expect(result.status).toBe(201);
    const payments = await db.payment.findMany({ where: { idempotencyKey: key } });
    expect(payments.length).toBe(2);
    expect(new Set(payments.map((p) => p.tenantId)).size).toBe(2);
  });

  it('PostgreSQL rejects duplicate OPEN session and OPEN shift inserts', async () => {
    const sessions = await Promise.allSettled([
      db.tableSession.create({ data: { tenantId, tableId, status: 'OPEN' } }),
      db.tableSession.create({ data: { tenantId, tableId, status: 'OPEN' } }),
    ]);
    expect(sessions.filter((r) => r.status === 'fulfilled').length).toBe(1);
    expect(sessions.filter((r) => r.status === 'rejected').length).toBe(1);
    // The fixture seeds one OPEN shift; remove it so this test exercises the
    // partial unique index from a clean slate (one winner, one rejection).
    await db.shift.deleteMany({ where: { tenantId } });
    const shifts = await Promise.allSettled([
      db.shift.create({ data: { tenantId, cashierUserId: 'pg-cashier', status: 'OPEN', openingCash: 0 } }),
      db.shift.create({ data: { tenantId, cashierUserId: 'pg-cashier', status: 'OPEN', openingCash: 0 } }),
    ]);
    expect(shifts.filter((r) => r.status === 'fulfilled').length).toBe(1);
    expect(shifts.filter((r) => r.status === 'rejected').length).toBe(1);
  });

  it('optimistic version predicate allows only one same-version transition', async () => {
    const owner = await loginPg('pg-owner-');
    const placed = await placeOrder('pg-optimistic-order');
    const order = await db.order.findFirst({ where: { tenantId, orderNumber: placed.order.orderNumber } });
    await patchJson(`/api/staff/orders/${order!.id}/status`, { status: 'ACCEPTED' }, owner);
    setOrderStatusTransitionVersionOverride(1);
    try {
      const [a, b] = await Promise.all([
        patchJson(`/api/staff/orders/${order!.id}/status`, { status: 'PREPARING' }, owner),
        patchJson(`/api/staff/orders/${order!.id}/status`, { status: 'CANCELLED', reason: 'race test' }, owner),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const final = await db.order.findUnique({ where: { id: order!.id } });
      expect(final!.version).toBe(2);
      expect(await db.auditLog.count({ where: { tenantId, action: 'ORDER_STATUS_CHANGED' } })).toBe(2);
    } finally {
      setOrderStatusTransitionVersionOverride(null);
    }
  });

  it('FOR UPDATE serializes concurrent transactions on the same session row', async () => {
    const pending = await placeOrder('pg-lock-order');
    const bill = await db.tableSession.findFirst({ where: { tenantId, status: 'OPEN' } });
    expect(bill).not.toBeNull();
    expect(pending.order.orderNumber).toContain('ORD-');

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let holderDone = false;
    const holder = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TableSession" WHERE "id" = ${bill!.id} FOR UPDATE`;
      await gate;
      holderDone = true;
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 200));
      const contender = db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "TableSession" WHERE "id" = ${bill!.id} FOR UPDATE`;
      });
      const outcome = await Promise.race([
        contender.then(() => 'completed' as const),
        new Promise<'blocked'>((resolve) => setTimeout(() => resolve('blocked'), 300)),
      ]);
      expect(holderDone).toBe(false);
      expect(outcome).toBe('blocked');
      release();
      await Promise.all([holder, contender]);
    } finally {
      release();
    }
  });

  it('interactive transaction rollback leaves no partial payment or audit row', async () => {
    const cashier = await loginPg('pg-cashier-');
    await placeOrder('pg-rollback-order');
    const sid = await openBill(cashier);
    const key = 'pg-rollback-payment';
    await expect(
      db.$transaction(async (tx) => {
        await tx.payment.create({
          data: {
            tenantId,
            tableSessionId: sid,
            method: 'CASH',
            status: 'PAID',
            amount: 24000,
            amountTendered: 24000,
            changeDue: 0,
            idempotencyKey: key,
            idempotencyPayloadHash: 'test',
          },
        });
        throw new Error('deliberate rollback');
      }),
    ).rejects.toThrow('deliberate rollback');
    expect(await db.payment.count({ where: { tenantId, idempotencyKey: key } })).toBe(0);
    expect(await db.auditLog.count({ where: { tenantId, action: 'PAYMENT_CASH_RECORDED' } })).toBe(0);
  });
});
