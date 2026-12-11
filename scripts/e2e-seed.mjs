import { createHash, randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { assertDatabaseTargetAllowed } from './db-safety.mjs';
import { assertDisposable, parsePgUrl } from './docker-pg.mjs';
import { createPrismaClient } from './prisma-client.mjs';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

assertDatabaseTargetAllowed('browser E2E seed');
const credential = parsePgUrl(process.env.DATABASE_URL);
assertDisposable(credential.database);

const scrypt = promisify(scryptCallback);
const hashPassword = async (password) => {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${(await scrypt(password, salt, 64)).toString('hex')}`;
};

const db = await createPrismaClient();
try {
  if ((await db.tenant.count()) !== 0) throw new Error('E2E database is not empty');
  const passwordHash = await hashPassword('password123');

  async function tenant(slug, name, timezone, tokenPrefix) {
    const row = await db.tenant.create({
      data: { name, slug, timezone, settings: JSON.stringify({ qrisMerchantName: name, qrisStaticPayload: 'E2E-QRIS-PAYLOAD' }) },
    });
    const users = {};
    for (const [key, role] of Object.entries({ owner: 'OWNER', waiter: 'WAITER', kitchen: 'KITCHEN', cashier: 'CASHIER' })) {
      const user = await db.user.create({
        data: { name: `${name} ${key}`, email: `${slug}-${key}@test.local`, passwordHash },
      });
      await db.tenantMembership.create({
        data: { tenantId: row.id, userId: user.id, displayName: `${name} ${key}`, role },
      });
      users[key] = user;
    }
    const table = await db.diningTable.create({
      data: {
        tenantId: row.id,
        tableNumber: '01',
        displayName: `${name} Meja 01`,
        publicTokenHash: sha256(`${tokenPrefix}-01`),
      },
    });
    const category = await db.menuCategory.create({ data: { tenantId: row.id, name: 'Kopi' } });
    const item = await db.menuItem.create({
      data: { tenantId: row.id, categoryId: category.id, name: `${name} Kopi Susu`, price: 12000 },
    });
    await db.shift.create({
      data: {
        tenantId: row.id,
        cashierUserId: users.cashier.id,
        openedByUserId: users.owner.id,
        openingCash: 0,
        status: 'OPEN',
        businessDate: '2026-01-01',
      },
    });
    return { row, users, table, item };
  }

  const a = await tenant('e2e-a', 'E2E A', 'Asia/Jakarta', 'e2e-table-token-a');
  const b = await tenant('e2e-b', 'E2E B', 'UTC', 'e2e-table-token-b');
  console.log(
    JSON.stringify({
      ok: true,
      tenants: [a.row.id, b.row.id],
      tokens: ['e2e-table-token-a-01', 'e2e-table-token-b-01'],
      emails: {
        ownerA: 'e2e-a-owner@test.local',
        waiterA: 'e2e-a-waiter@test.local',
        kitchenA: 'e2e-a-kitchen@test.local',
        cashierA: 'e2e-a-cashier@test.local',
        ownerB: 'e2e-b-owner@test.local',
      },
      itemA: a.item.id,
      itemB: b.item.id,
    }),
  );
} finally {
  await db.$disconnect();
}
