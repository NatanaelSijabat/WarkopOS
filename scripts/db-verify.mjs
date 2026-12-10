import { assertDatabaseTargetAllowed } from './db-safety.mjs';

export const REQUIRED_INDEXES = [
  'one_open_session_per_table',
  'one_open_shift_per_tenant',
  'one_pending_payment_per_session',
];

export async function verifyConstraints(db) {
  assertDatabaseTargetAllowed('verify integrity constraints');
  const url = process.env.DATABASE_URL;
  let found;
  if (url.startsWith('file:')) {
    found = await db.$queryRawUnsafe(
      `SELECT name FROM sqlite_master WHERE type = 'index' AND name IN ('${REQUIRED_INDEXES.join("', '")}')`,
    );
  } else {
    found = await db.$queryRawUnsafe(
      `SELECT indexname AS name FROM pg_indexes WHERE indexname IN ('${REQUIRED_INDEXES.join("', '")}')`,
    );
  }
  const names = new Set(found.map((row) => row.name));
  const missing = REQUIRED_INDEXES.filter((name) => !names.has(name));
  if (missing.length > 0) throw new Error(`Missing integrity indexes: ${missing.join(', ')}`);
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
