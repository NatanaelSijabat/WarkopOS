import { readFileSync } from 'node:fs';
import { assertDatabaseTargetAllowed } from './db-safety.mjs';
import { verifyConstraints } from './db-verify.mjs';

// Validate the target before importing Prisma Client, which can load .env.
assertDatabaseTargetAllowed('apply integrity constraints');
const { createPrismaClient } = await import('./prisma-client.mjs');

const file = new URL('../apps/api/prisma/migrations/20261209000000_integrity_constraints/migration.sql', import.meta.url);
const statements = readFileSync(file, 'utf8')
  .split(';')
  .map((part) =>
    part
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .trim(),
  )
  .filter((part) => part.length > 0);

// SQLite cannot add CHECK constraints to existing tables, so db-push databases
// get CHECK-equivalent BEFORE INSERT/UPDATE triggers. PostgreSQL uses real
// CHECK constraints from its migration history instead.
const isSqlite = (process.env.DATABASE_URL ?? '').startsWith('file:');
let triggerStatements = [];
if (isSqlite) {
  const checkFile = new URL('./check-triggers.sql', import.meta.url);
  const triggerText = readFileSync(checkFile, 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  triggerStatements = triggerText
    .split(/END;\s*/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => `${part} END;`);
}

const db = await createPrismaClient();
try {
  for (const statement of statements) {
    await db.$executeRawUnsafe(statement);
  }
  for (const statement of triggerStatements) {
    await db.$executeRawUnsafe(statement);
  }
  const verified = await verifyConstraints(db);
  const triggerNote = triggerStatements.length > 0 ? ` + ${triggerStatements.length} check triggers` : '';
  console.log(`Applied ${statements.length} integrity constraints${triggerNote}; verified: ${verified.join(', ')}`);
} finally {
  await db.$disconnect();
}
