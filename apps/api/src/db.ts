import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { warkopPrisma?: PrismaClient };

export const db: PrismaClient =
  globalForPrisma.warkopPrisma ??
  new PrismaClient({ log: process.env.NODE_ENV === 'test' ? [] : ['error', 'warn'] });

if (process.env.NODE_ENV !== 'production') globalForPrisma.warkopPrisma = db;

export type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];
