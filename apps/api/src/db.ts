import type { PrismaClient as DefaultPrismaClient } from '@prisma/client';

type ClientConstructor = new (options?: {
  log?: Array<'error' | 'warn' | 'info' | 'query'>;
}) => DefaultPrismaClient;

const databaseUrl = process.env.DATABASE_URL ?? 'file:./dev.db';
const isSqlite = databaseUrl.startsWith('file:');
const postgresClientPath = '../prisma/generated/postgres/client/index.js';

// Runtime client selection: local SQLite uses the default generated client;
// official PostgreSQL uses the separately generated client. The variable path
// keeps TypeScript from resolving a generated file that may not exist yet.
const { PrismaClient } = (
  isSqlite
    ? await import('@prisma/client')
    : await import(postgresClientPath)
) as unknown as { PrismaClient: ClientConstructor };

const globalForPrisma = globalThis as unknown as { warkopPrisma?: DefaultPrismaClient };

export const db: DefaultPrismaClient =
  globalForPrisma.warkopPrisma ??
  new PrismaClient({ log: process.env.NODE_ENV === 'test' ? [] : ['error', 'warn'] });

if (process.env.NODE_ENV !== 'production') globalForPrisma.warkopPrisma = db;

export type Tx = Parameters<Parameters<DefaultPrismaClient['$transaction']>[0]>[0];
