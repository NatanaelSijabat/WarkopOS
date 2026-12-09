import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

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

const db = new PrismaClient();
try {
  for (const statement of statements) {
    await db.$executeRawUnsafe(statement);
  }
  console.log(`Applied ${statements.length} integrity constraints`);
} finally {
  await db.$disconnect();
}
