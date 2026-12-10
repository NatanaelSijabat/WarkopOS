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

const db = await createPrismaClient();
try {
  for (const statement of statements) {
    await db.$executeRawUnsafe(statement);
  }
  const verified = await verifyConstraints(db);
  console.log(`Applied ${statements.length} integrity constraints; verified: ${verified.join(', ')}`);
} finally {
  await db.$disconnect();
}
