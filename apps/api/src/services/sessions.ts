import { Prisma } from '@prisma/client';
import { db, type Tx } from '../db';
import { conflict, notFound } from '../lib/errors';
import { sha256 } from '../lib/crypto';
import { lockSessionForUpdate, lockTableForSessionCreation } from '../lib/locking';

export async function findTableByPublicToken(tenantScopedClient: Tx | typeof db, token: string) {
  return tenantScopedClient.diningTable.findUnique({
    where: { publicTokenHash: sha256(token) },
  });
}

/**
 * Resolves the active tab for a table. A single OPEN session is enforced by a
 * partial unique index; concurrent creation is serialized by an advisory lock
 * on PostgreSQL, and the winner is reconciled on conflict.
 */
export async function resolveOpenSession(
  tx: Tx,
  tenantId: string,
  tableId: string,
  actorUserId: string | null,
  operation = 'resolveOpenSession',
): Promise<string> {
  const open = await tx.tableSession.findFirst({
    where: { tenantId, tableId, status: 'OPEN' },
    orderBy: { openedAt: 'desc' },
  });
  if (open) {
    await lockSessionForUpdate(tx, tenantId, open.id, operation);
    const confirmed = await tx.tableSession.findFirst({
      where: { id: open.id, tenantId, status: 'OPEN' },
    });
    if (!confirmed) throw conflict('Table session is no longer open');
    return confirmed.id;
  }

  await lockTableForSessionCreation(tx, tenantId, tableId);
  const afterLock = await tx.tableSession.findFirst({
    where: { tenantId, tableId, status: 'OPEN' },
    orderBy: { openedAt: 'desc' },
  });
  if (afterLock) {
    await lockSessionForUpdate(tx, tenantId, afterLock.id, operation);
    const confirmed = await tx.tableSession.findFirst({
      where: { id: afterLock.id, tenantId, status: 'OPEN' },
    });
    if (!confirmed) throw conflict('Table session is no longer open');
    return confirmed.id;
  }

  const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw notFound('Tenant not found');

  try {
    const created = await tx.tableSession.create({
      data: { tenantId, tableId, status: 'OPEN', openedByUserId: actorUserId },
    });
    await tx.diningTable.update({ where: { id: tableId }, data: { status: 'OCCUPIED' } });
    return created.id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const winner = await tx.tableSession.findFirst({
        where: { tenantId, tableId, status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
      });
      if (winner) return winner.id;
    }
    throw error;
  }
}
