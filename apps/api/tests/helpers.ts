process.env.DATABASE_URL = 'file:./test.db';
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret-at-least-16-characters';
process.env.TRUST_PROXY = '1';

const { db } = await import('../src/db');
const { app } = await import('../src/index');
const { hashPassword, sha256 } = await import('../src/lib/crypto');
const { DEFAULT_SETTINGS } = await import('../src/config');
const { clearAllRateLimits } = await import('../src/lib/access');
const { clearLoginAttempts } = await import('../src/routes/auth');

export { db, app };

export const TOKENS = { tableA: 'test-table-token-a1', tableB: 'test-table-token-b1' };

export interface AuthSession {
  cookie: string;
  csrf: string;
}

let ipCounter = 10;
export function nextTestIp(): string {
  ipCounter = (ipCounter % 200) + 10;
  return `203.0.113.${ipCounter}`;
}

export function authHeaders(session: AuthSession): Record<string, string> {
  return { cookie: session.cookie, 'x-csrf-token': session.csrf };
}

export async function reset() {
  const { resetTestControls } = await import('../src/test-control');
  resetTestControls();
  clearAllRateLimits();
  clearLoginAttempts();
  await db.auditLog.deleteMany();
  await db.waiterCall.deleteMany();
  await db.payment.deleteMany();
  await db.orderItem.deleteMany();
  await db.order.deleteMany();
  await db.tableSession.deleteMany();
  await db.menuItem.deleteMany();
  await db.menuCategory.deleteMany();
  await db.diningTable.deleteMany();
  await db.shiftRoster.deleteMany();
  await db.shiftTemplateAssignment.deleteMany();
  await db.shiftTemplate.deleteMany();
  await db.shift.deleteMany();
  await db.authSession.deleteMany();
  await db.tenantMembership.deleteMany();
  await db.user.deleteMany();
  await db.tenant.deleteMany();
}

async function makeTenant(slug: string, name: string) {
  return db.tenant.create({
    data: {
      slug,
      name,
      timezone: 'Asia/Jakarta',
      settings: JSON.stringify({
        ...DEFAULT_SETTINGS,
        qrisMerchantName: name,
        qrisStaticPayload: 'TEST-QRIS-PAYLOAD',
      }),
    },
  });
}

export interface SeedResult {
  tenantA: string;
  tenantB: string;
  itemA: string;
  itemB: string;
  unavailableA: string;
  tableA: string;
  tableB: string;
  cashierA: string;
  ownerA: string;
}

export async function seed(): Promise<SeedResult> {
  const a = await makeTenant('test-a', 'Tenant A');
  const b = await makeTenant('test-b', 'Tenant B');
  const passwordHash = await hashPassword('password123');
  const users = await Promise.all([
    db.user.create({ data: { email: 'a-owner@test.local', name: 'Owner A', passwordHash } }),
    db.user.create({ data: { email: 'a-cashier@test.local', name: 'Cashier A', passwordHash } }),
    db.user.create({ data: { email: 'a-waiter@test.local', name: 'Waiter A', passwordHash } }),
    db.user.create({ data: { email: 'a-kitchen@test.local', name: 'Kitchen A', passwordHash } }),
    db.user.create({ data: { email: 'b-owner@test.local', name: 'Owner B', passwordHash } }),
  ]);
  await db.tenantMembership.createMany({
    data: [
      { tenantId: a.id, userId: users[0]!.id, displayName: 'Owner A', role: 'OWNER' },
      { tenantId: a.id, userId: users[1]!.id, displayName: 'Cashier A', role: 'CASHIER' },
      { tenantId: a.id, userId: users[2]!.id, displayName: 'Waiter A', role: 'WAITER' },
      { tenantId: a.id, userId: users[3]!.id, displayName: 'Kitchen A', role: 'KITCHEN' },
      { tenantId: b.id, userId: users[4]!.id, displayName: 'Owner B', role: 'OWNER' },
    ],
  });
  // Financial tests assume an active shift exists; shift-specific tests clear it first.
  await db.shift.create({
    data: {
      tenantId: a.id,
      cashierUserId: users[1]!.id,
      openedByUserId: users[0]!.id,
      openingCash: 0,
      status: 'OPEN',
      businessDate: '2026-01-01',
    },
  });
  await db.shift.create({
    data: {
      tenantId: b.id,
      cashierUserId: users[4]!.id,
      openedByUserId: users[4]!.id,
      openingCash: 0,
      status: 'OPEN',
      businessDate: '2026-01-01',
    },
  });
  const tableA = await db.diningTable.create({
    data: { tenantId: a.id, tableNumber: '01', displayName: 'Meja 01', publicTokenHash: sha256(TOKENS.tableA) },
  });
  const tableB = await db.diningTable.create({
    data: { tenantId: b.id, tableNumber: '01', displayName: 'Meja B01', publicTokenHash: sha256(TOKENS.tableB) },
  });
  const categoryA = await db.menuCategory.create({ data: { tenantId: a.id, name: 'Kopi' } });
  const categoryB = await db.menuCategory.create({ data: { tenantId: b.id, name: 'Kopi' } });
  const itemA = await db.menuItem.create({
    data: { tenantId: a.id, categoryId: categoryA.id, name: 'Kopi Susu', price: 12000 },
  });
  const unavailableA = await db.menuItem.create({
    data: { tenantId: a.id, categoryId: categoryA.id, name: 'Teh Habis', price: 6000, isAvailable: false },
  });
  const itemB = await db.menuItem.create({
    data: { tenantId: b.id, categoryId: categoryB.id, name: 'Kopi B', price: 9000 },
  });
  return {
    tenantA: a.id,
    tenantB: b.id,
    itemA: itemA.id,
    itemB: itemB.id,
    unavailableA: unavailableA.id,
    tableA: tableA.id,
    tableB: tableB.id,
    cashierA: users[1]!.id,
    ownerA: users[0]!.id,
  };
}

export async function login(email: string, password = 'password123'): Promise<AuthSession> {
  const response = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': nextTestIp() },
    body: JSON.stringify({ email, password }),
  });
  if (response.status !== 200) throw new Error(`Login failed: ${await response.text()}`);
  const headers = response.headers as unknown as { getSetCookie?: () => string[] };
  const cookies = headers.getSetCookie?.() ?? [response.headers.get('set-cookie') ?? ''];
  const sessionCookie = cookies.find((value) => value.startsWith('warkop_session='));
  const csrfCookie = cookies.find((value) => value.startsWith('warkop_csrf='));
  if (!sessionCookie || !csrfCookie) throw new Error('Missing session or CSRF cookie');
  return {
    cookie: `${sessionCookie.split(';')[0]!}; ${csrfCookie.split(';')[0]!}`,
    csrf: decodeURIComponent(csrfCookie.split(';')[0]!.slice('warkop_csrf='.length)),
  };
}

export async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}
