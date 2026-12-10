import { assertDatabaseTargetAllowed } from './db-safety.mjs';
import { assertDisposable, parsePgUrl } from './docker-pg.mjs';
import { createPrismaClient } from './prisma-client.mjs';
import { verifyConstraints } from './db-verify.mjs';

assertDatabaseTargetAllowed('backup rehearsal verification');
const credential = parsePgUrl(process.env.DATABASE_URL);
assertDisposable(credential.database);

const db = await createPrismaClient();
try {
  await verifyConstraints(db);
  const tenants = await db.tenant.findMany({ select: { id: true, name: true, timezone: true } });
  if (tenants.length !== 2) throw new Error(`Expected 2 tenants, found ${tenants.length}`);
  const tenantIds = new Set(tenants.map((tenant) => tenant.id));
  const tables = await db.diningTable.findMany({ select: { id: true, tenantId: true } });
  const orders = await db.order.findMany({ select: { id: true, tenantId: true, total: true, status: true } });
  const payments = await db.payment.findMany({ select: { id: true, tenantId: true, amount: true, status: true } });
  const audits = await db.auditLog.findMany({ select: { id: true, tenantId: true, action: true } });
  if (tables.length !== 2) throw new Error(`Expected 2 tables, found ${tables.length}`);
  if (orders.length !== 1) throw new Error(`Expected 1 order, found ${orders.length}`);
  if (payments.length !== 1) throw new Error(`Expected 1 payment, found ${payments.length}`);
  if (audits.length !== 1) throw new Error(`Expected 1 audit record, found ${audits.length}`);
  for (const rows of [tables, orders, payments, audits]) {
    if (rows.some((row) => !tenantIds.has(row.tenantId))) throw new Error('Cross-tenant row found');
  }
  const billed = orders.reduce((sum, order) => sum + order.total, 0);
  const collected = payments.filter((p) => p.status === 'PAID').reduce((sum, p) => sum + p.amount, 0);
  if (billed !== 24000 || collected !== 24000) {
    throw new Error(`Financial mismatch: billed=${billed}, collected=${collected}`);
  }
  if (orders.some((order) => order.status === 'CANCELLED')) throw new Error('Unexpected cancelled order');
  if (audits.length !== 1) throw new Error('Audit records missing or duplicated');
  console.log(
    JSON.stringify({
      ok: true,
      tenants: tenants.length,
      tables: tables.length,
      orders: orders.length,
      payments: payments.length,
      audits: audits.length,
      billed,
      collected,
      balance: billed - collected,
    }),
  );
} finally {
  await db.$disconnect();
}
