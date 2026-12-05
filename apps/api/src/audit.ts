import type { Tx } from './db';

interface AuditInput {
  tenantId: string;
  actorUserId?: string | null;
  actorLabel: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  requestId: string;
}

function snapshot(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value);
}

/** Writes an audit record inside the caller's transaction. */
export async function audit(client: PrismaClientLike, input: AuditInput): Promise<void> {
  await client.auditLog.create({
    data: {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId ?? null,
      actorLabel: input.actorLabel,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      beforeSnapshot: snapshot(input.before),
      afterSnapshot: snapshot(input.after),
      reason: input.reason ?? null,
      requestId: input.requestId,
    },
  });
}

type PrismaClientLike = Pick<Tx, 'auditLog'>;
