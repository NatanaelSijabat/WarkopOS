process.env.DATABASE_URL = 'file:./test.db';
process.env.NODE_ENV = 'test';

const { db } = await import('../src/db');
const { app } = await import('../src/index');
const { hashPassword, sha256 } = await import('../src/lib/crypto');
const { DEFAULT_SETTINGS } = await import('../src/config');

export { db, app };

export const TOKENS = {
  tableA: 'test-table-token-a1',
  tableB: 'test-table-token-b1',
};

export async function reset() {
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

async function makeTenant(slug: string, name: string) {
  return db.tenant.create({
    data: {
      slug,
      name,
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
  orderTokenA: string;
}

export async function seed(): Promise<SeedResult> {
  const a = await makeTenant('test-a', 'Tenant A');
  const b = await makeTenant('test-b', 'Tenant B');
  const passwordHash = await hashPassword('password123');
  const users = await Promise.all([
    db.user.create({ data: { email: 'a-owner@test.local', name: 'Owner A', passwordHash } }),
    db.user.create({ data: { email: 'a-cashier@test.local', name: 'Cashier A', passwordHash } }),
    db.user.create({ data: { email: 'a-waiter@test.local', name: 'Waiter A', passwordHash } }),
    db.user.create({ data: { email: 'b-owner@test.local', name: 'Owner B', passwordHash } }),
  ]);
  await db.tenantMembership.createMany({
    data: [
      { tenantId: a.id, userId: users[0]!.id, role: 'OWNER' },
      { tenantId: a.id, userId: users[1]!.id, role: 'CASHIER' },
      { tenantId: a.id, userId: users[2]!.id, role: 'WAITER' },
      { tenantId: b.id, userId: users[3]!.id, role: 'OWNER' },
    ],
  });
  const tableA = await db.diningTable.create({
    data: {
      tenantId: a.id,
      tableNumber: '01',
      displayName: 'Meja 01',
      publicTokenHash: sha256(TOKENS.tableA),
    },
  });
  const tableB = await db.diningTable.create({
    data: {
      tenantId: b.id,
      tableNumber: '01',
      displayName: 'Meja B01',
      publicTokenHash: sha256(TOKENS.tableB),
    },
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
    orderTokenA: '',
  };
}

export async function login(email: string, password = 'password123'): Promise<string> {
  const response = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (response.status !== 200) throw new Error(`Login failed: ${await response.text()}`);
  const cookie = response.headers.get('set-cookie');
  if (!cookie) throw new Error('No session cookie');
  return cookie.split(';')[0]!;
}

export async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}
