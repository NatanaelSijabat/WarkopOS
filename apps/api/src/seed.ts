/**
 * DEVELOPMENT SEED ONLY. Demonstration data, not real venue data.
 * Idempotent: safe to re-run. Never use these credentials in production.
 */
import { db } from './db';
import { hashPassword, sha256 } from './lib/crypto';
import { DEFAULT_SETTINGS } from './config';

const DEMO_PASSWORD = 'password123';

async function upsertTenant(name: string, slug: string, settings: Record<string, unknown> = {}) {
  const existing = await db.tenant.findUnique({ where: { slug } });
  if (existing) return existing;
  return db.tenant.create({
    data: {
      name,
      slug,
      timezone: 'Asia/Jakarta',
      settings: JSON.stringify({ ...DEFAULT_SETTINGS, qrisMerchantName: name, ...settings }),
    },
  });
}

async function upsertUser(email: string, name: string) {
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) return existing;
  return db.user.create({
    data: { email, name, passwordHash: await hashPassword(DEMO_PASSWORD) },
  });
}

async function seed() {
  if (process.env.NODE_ENV === 'production' || process.env.ALLOW_DEMO_SEED !== '1') {
    throw new Error('Demo seed is disabled. Set ALLOW_DEMO_SEED=1 in a non-production environment.');
  }
  const alpha = await upsertTenant('Warkop Demo (Tenant A)', 'warkop-demo', {
    qrisStaticPayload: '00020101021226660014ID.CO.QRIS.WWW0215ID2023000000000001',
  });
  const beta = await upsertTenant('Kopi Demo (Tenant B)', 'kopi-demo');

  const roles = [
    ['owner@warkop.demo', 'Owner A', 'OWNER'],
    ['cashier@warkop.demo', 'Kasir A', 'CASHIER'],
    ['waiter@warkop.demo', 'Waiter A', 'WAITER'],
    ['kitchen@warkop.demo', 'Dapur A', 'KITCHEN'],
    ['manager@warkop.demo', 'Manajer A', 'MANAGER'],
  ] as const;
  for (const [email, name, role] of roles) {
    const user = await upsertUser(email, name);
    await db.tenantMembership.upsert({
      where: { tenantId_userId: { tenantId: alpha.id, userId: user.id } },
      create: { tenantId: alpha.id, userId: user.id, displayName: name, role },
      update: { displayName: name, role, status: 'ACTIVE' },
    });
  }
  const betaOwner = await upsertUser('owner@kopi.demo', 'Owner B');
  await db.tenantMembership.upsert({
    where: { tenantId_userId: { tenantId: beta.id, userId: betaOwner.id } },
    create: { tenantId: beta.id, userId: betaOwner.id, displayName: 'Owner B', role: 'OWNER' },
    update: { displayName: 'Owner B', role: 'OWNER', status: 'ACTIVE' },
  });

  for (const [tenant, prefix] of [
    [alpha, 'demo-table-token'],
    [beta, 'beta-table-token'],
  ] as const) {
    for (let i = 1; i <= 5; i += 1) {
      const tableNumber = String(i).padStart(2, '0');
      const token = `${prefix}-${tableNumber}`;
      await db.diningTable.upsert({
        where: { tenantId_tableNumber: { tenantId: tenant.id, tableNumber } },
        create: {
          tenantId: tenant.id,
          tableNumber,
          displayName: `Meja ${tableNumber}`,
          publicTokenHash: sha256(token),
        },
        update: { publicTokenHash: sha256(token), tokenActive: true },
      });
    }
    const categories = [
      ['Kopi', 1],
      ['Teh', 2],
      ['Makanan', 3],
    ] as const;
    for (const [name, sortOrder] of categories) {
      const category = await db.menuCategory.upsert({
        where: { id: `${tenant.slug}-${name.toLowerCase()}` },
        create: { id: `${tenant.slug}-${name.toLowerCase()}`, tenantId: tenant.id, name, sortOrder },
        update: { name, sortOrder, isActive: true },
      });
      const items: Array<[string, number]> =
        name === 'Kopi'
          ? [
              ['Kopi Hitam', 8000],
              ['Kopi Susu', 12000],
            ]
          : name === 'Teh'
            ? [['Teh Manis', 6000]]
            : [
                ['Indomie Goreng', 12000],
                ['Roti Bakar', 15000],
              ];
      for (const [itemName, price] of items) {
        const id = `${tenant.slug}-${itemName.toLowerCase().replace(/\s+/g, '-')}`;
        await db.menuItem.upsert({
          where: { id },
          create: { id, tenantId: tenant.id, categoryId: category.id, name: itemName, price },
          update: { categoryId: category.id, name: itemName, price, archivedAt: null, isAvailable: true },
        });
      }
    }
  }

  console.log('DEMO DATA SEEDED (development only)');
  console.log('Users: owner@warkop.demo / cashier@warkop.demo / waiter@warkop.demo / kitchen@warkop.demo');
  console.log(`Password for all demo users: ${DEMO_PASSWORD}`);
  console.log('Tenant A table tokens: demo-table-token-01 … demo-table-token-05');
  console.log('Tenant B table tokens: beta-table-token-01 … beta-table-token-05');
}

seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
