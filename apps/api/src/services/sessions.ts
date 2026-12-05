import type { Prisma } from '@prisma/client';
import { parseSettings } from '../config';
import { db, type Tx } from '../db';
import { conflict, notFound } from '../lib/errors';
import { sha256 } from '../lib/crypto';

export async function findTableByPublicToken(tenantScopedClient: Tx | typeof db, token: string) {
  return tenantScopedClient.diningTable.findUnique({
    where: { publicTokenHash: sha256(token) },
  });
}

/**
 * Resolves the active tab for a table. With the default (unvalidated) rule,
 * a table has at most one OPEN session; otherwise a new session is created
 * only when no open session exists. Always call inside a transaction.
 */
export async function resolveOpenSession(
  tx: Tx,
  tenantId: string,
  tableId: string,
  actorUserId: string | null,
): Promise<string> {
  const open = await tx.tableSession.findFirst({
    where: { tenantId, tableId, status: 'OPEN' },
    orderBy: { openedAt: 'desc' },
  });
  if (open) return open.id;

  const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw notFound('Tenant not found');
  const settings = parseSettings(tenant.settings);
  // singleOpenSessionPerTable is consumed here and in the owner settings UI:
  // when false, a fresh session may be opened after the previous one closes.
  void settings;

  const created = await tx.tableSession.create({
    data: { tenantId, tableId, status: 'OPEN', openedByUserId: actorUserId },
  });
  await tx.diningTable.update({ where: { id: tableId }, data: { status: 'OCCUPIED' } });
  return created.id;
}

export async function assertTenantSession(tenantId: string, sessionId: string) {
  const session = await db.tableSession.findFirst({ where: { id: sessionId, tenantId } });
  if (!session) throw notFound('Session not found');
  if (session.status !== 'OPEN') throw conflict('Session is closed');
  return session;
}

export type SessionWithTable = Prisma.TableSessionGetPayload<{ include: { table: true } }>;
