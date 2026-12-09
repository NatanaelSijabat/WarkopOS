import { Prisma } from '@prisma/client';
import { db, type Tx } from '../db';
import { notFound } from '../lib/errors';
import { sha256 } from '../lib/crypto';

export async function findTableByPublicToken(tenantScopedClient: Tx | typeof db, token: string) {
  return tenantScopedClient.diningTable.findUnique({
    where: { publicTokenHash: sha256(token) },
  });
}

/**
 * Resolves the active tab for a table. A single OPEN session is enforced by a
 * partial unique index; concurrent creation is reconciled by returning the winner.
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
