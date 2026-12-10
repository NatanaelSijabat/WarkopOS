import type { Tx } from '../db';
import { getSessionLockTestHook } from '../test-control';

const isSqlite = (process.env.DATABASE_URL ?? 'file:./dev.db').startsWith('file:');

/**
 * Canonical lock ordering for every transaction that mutates session financial
 * or cancellation state: acquire the TableSession row first, then re-read the
 * dependent order/payment rows. SQLite relies on write serialization.
 */
export async function lockSessionForUpdate(
  tx: Tx,
  tenantId: string,
  sessionId: string,
  operation = 'operation',
): Promise<void> {
  if (isSqlite) return;
  await tx.$queryRaw`SELECT "id" FROM "TableSession" WHERE "id" = ${sessionId} AND "tenantId" = ${tenantId} FOR UPDATE`;
  const hook = getSessionLockTestHook();
  if (hook) await hook(sessionId, operation);
}

/**
 * Serializes creation of a first OPEN session for a table when no session row
 * exists yet. Uses a transaction-scoped advisory lock on PostgreSQL; SQLite
 * relies on the partial unique index and write serialization.
 */
export async function lockTableForSessionCreation(
  tx: Tx,
  tenantId: string,
  tableId: string,
): Promise<void> {
  if (isSqlite) return;
  await tx.$queryRaw`SELECT 1 AS acquired WHERE pg_advisory_xact_lock(hashtext(${`${tenantId}:${tableId}`})::bigint) IS NULL`;
}
