import { assertDatabaseTargetAllowed } from './db-safety.mjs';

export const REQUIRED_INDEXES = [
  'one_open_session_per_table',
  'one_open_shift_per_tenant',
  'one_pending_payment_per_session',
];

const EXPECTED_INDEXES = {
  one_open_session_per_table: { table: 'TableSession', columns: ['tableId'], predicate: "status = 'OPEN'" },
  one_open_shift_per_tenant: { table: 'Shift', columns: ['tenantId'], predicate: "status = 'OPEN'" },
  one_pending_payment_per_session: {
    table: 'Payment',
    columns: ['tableSessionId'],
    predicate: "status = 'PENDING_VERIFICATION'",
  },
};

function normalizeIndexSql(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/["`]/g, '')
    .replace(/::text\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function indexDefinitionMatches(name, row) {
  const expected = EXPECTED_INDEXES[name];
  if (!expected || !row) return false;
  if (String(row.table_name ?? '').toLowerCase() !== expected.table.toLowerCase()) return false;
  const definition = normalizeIndexSql(row.definition);
  const tableFragment = expected.table.toLowerCase();
  const columnFragment = `(${expected.columns.join(', ').toLowerCase()})`;
  const predicateFragment = expected.predicate.toLowerCase();
  return (
    definition.includes(`unique index ${name.toLowerCase()}`) &&
    (definition.includes(`on ${tableFragment} `) || definition.includes(`on public.${tableFragment} `)) &&
    definition.includes(columnFragment) &&
    definition.includes(`where`) &&
    definition.includes(predicateFragment)
  );
}

export async function verifyConstraints(db) {
  assertDatabaseTargetAllowed('verify integrity constraints');
  const url = process.env.DATABASE_URL;
  let found;
  if (url.startsWith('file:')) {
    found = await db.$queryRawUnsafe(
      `SELECT name, tbl_name AS table_name, sql AS definition FROM sqlite_master WHERE type = 'index' AND name IN ('${REQUIRED_INDEXES.join("', '")}')`,
    );
  } else {
    found = await db.$queryRawUnsafe(
      `SELECT indexname AS name, tablename AS table_name, indexdef AS definition FROM pg_indexes WHERE indexname IN ('${REQUIRED_INDEXES.join("', '")}')`,
    );
  }
  const byName = new Map(found.map((row) => [row.name, row]));
  const missing = REQUIRED_INDEXES.filter((name) => !byName.has(name));
  if (missing.length > 0) throw new Error(`Missing integrity indexes: ${missing.join(', ')}`);
  const invalid = REQUIRED_INDEXES.filter((name) => !indexDefinitionMatches(name, byName.get(name)));
  if (invalid.length > 0) throw new Error(`Invalid integrity index definitions: ${invalid.join(', ')}`);
  return REQUIRED_INDEXES;
}

if (process.argv[1]?.endsWith('db-verify.mjs')) {
  assertDatabaseTargetAllowed('verify integrity constraints');
  // Dynamic import: Prisma Client may load .env; validation must happen first.
  const { createPrismaClient } = await import('./prisma-client.mjs');
  const db = await createPrismaClient();
  try {
    const verified = await verifyConstraints(db);
    console.log(`Verified integrity indexes: ${verified.join(', ')}`);
  } finally {
    await db.$disconnect();
  }
}
