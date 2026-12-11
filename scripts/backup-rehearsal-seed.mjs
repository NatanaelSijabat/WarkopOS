import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { assertDatabaseTargetAllowed } from './db-safety.mjs';
import { assertDisposable, parsePgUrl } from './docker-pg.mjs';
import { createPrismaClient } from './prisma-client.mjs';

assertDatabaseTargetAllowed('backup rehearsal seed');
const credential = parsePgUrl(process.env.DATABASE_URL);
assertDisposable(credential.database);

const scrypt = promisify(scryptCallback);
const hashPassword = async (password) => {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${derived.toString('hex')}`;
};

const db = await createPrismaClient();
try {
  if ((await db.tenant.count()) !== 0) throw new Error('Source database is not empty');
  const passwordHash = await hashPassword('password123');

  const tenantA = await db.tenant.create({
    data: { name: 'Rehearsal A', slug: 'rehearsal-a', timezone: 'Asia/Jakarta' },
  });
  const tenantB = await db.tenant.create({
    data: { name: 'Rehearsal B', slug: 'rehearsal-b', timezone: 'UTC' },
  });
  const ownerA = await db.user.create({ data: { name: 'Owner A', email: 'rehearsal-a@test.local', passwordHash } });
  const ownerB = await db.user.create({ data: { name: 'Owner B', email: 'rehearsal-b@test.local', passwordHash } });
  await db.tenantMembership.createMany({
    data: [
      { tenantId: tenantA.id, userId: ownerA.id, displayName: 'Owner A', role: 'OWNER' },
      { tenantId: tenantB.id, userId: ownerB.id, displayName: 'Owner B', role: 'OWNER' },
    ],
  });

  const tableA = await db.diningTable.create({
    data: { tenantId: tenantA.id, tableNumber: '01', displayName: 'Meja A01', publicTokenHash: 'seed-a' },
  });
  await db.diningTable.create({
    data: { tenantId: tenantB.id, tableNumber: '01', displayName: 'Meja B01', publicTokenHash: 'seed-b' },
  });
  const categoryA = await db.menuCategory.create({ data: { tenantId: tenantA.id, name: 'Kopi' } });
  const itemA = await db.menuItem.create({
    data: { tenantId: tenantA.id, categoryId: categoryA.id, name: 'Kopi Susu', price: 12000 },
  });

  const session = await db.tableSession.create({
    data: { tenantId: tenantA.id, tableId: tableA.id, status: 'OPEN', openedByUserId: ownerA.id },
  });
  const order = await db.order.create({
    data: {
      tenantId: tenantA.id,
      tableSessionId: session.id,
      orderNumber: 'REHEARSAL-ORDER-1',
      source: 'WAITER',
      status: 'SERVED',
      subtotal: 24000,
      adjustmentTotal: 0,
      total: 24000,
      createdByUserId: ownerA.id,
      publicOrderTokenHash: 'rehearsal-order-hash',
      idempotencyKey: 'rehearsal-order-key',
      idempotencyPayloadHash: 'rehearsal-order-payload',
      items: {
        create: {
          // tenantId/orderId derived from the parent order via the composite relation.
          menuItemId: itemA.id,
          itemNameSnapshot: 'Kopi Susu',
          unitPriceSnapshot: 12000,
          quantity: 2,
          lineTotal: 24000,
          station: 'DEFAULT',
        },
      },
    },
  });
  await db.payment.create({
    data: {
      tenantId: tenantA.id,
      tableSessionId: session.id,
      method: 'CASH',
      status: 'PAID',
      amount: 24000,
      amountTendered: 30000,
      changeDue: 6000,
      receivedByUserId: ownerA.id,
      verifiedByUserId: ownerA.id,
      verifiedAt: new Date(),
      idempotencyKey: 'rehearsal-payment-key',
      idempotencyPayloadHash: 'rehearsal-payment-payload',
    },
  });
  await db.auditLog.create({
    data: {
      tenantId: tenantA.id,
      actorUserId: ownerA.id,
      actorLabel: 'Owner A',
      action: 'PAYMENT_CASH_RECORDED',
      entityType: 'PAYMENT',
      entityId: order.id,
      afterSnapshot: JSON.stringify({ amount: 24000 }),
      requestId: 'rehearsal-request',
    },
  });
  console.log(JSON.stringify({ ok: true, tenants: 2, tables: 2, orders: 1, payments: 1 }));
} finally {
  await db.$disconnect();
}
