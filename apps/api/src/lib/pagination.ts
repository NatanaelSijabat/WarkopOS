import { badRequest } from './errors';

/** Opaque cursor over (timestamp, id) — the id breaks createdAt ties. */
export interface PageCursor {
  at: string;
  id: string;
}

export function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify({ at: at.toISOString(), id })).toString('base64url');
}

export function decodeCursor(value: string | undefined): PageCursor | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null) throw new Error('invalid cursor');
    const { at, id } = parsed as { at?: unknown; id?: unknown };
    if (typeof at !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(at))) {
      throw new Error('invalid cursor');
    }
    return { at, id };
  } catch {
    throw badRequest('Invalid pagination cursor');
  }
}

/** Prisma where-fragment that keeps only rows strictly older than the cursor. */
export function beforeCursor(cursor: PageCursor | undefined, field: 'createdAt' | 'openedAt'): Record<string, unknown> {
  if (!cursor) return {};
  const at = new Date(cursor.at);
  return {
    OR: [
      { [field]: { lt: at } },
      { [field]: at, id: { lt: cursor.id } },
    ],
  };
}

export function paginate<T>(
  rows: T[],
  limit: number,
  timeOf: (row: T) => Date,
  idOf: (row: T) => string,
): { items: T[]; nextCursor: string | null } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: hasMore && last ? encodeCursor(timeOf(last), idOf(last)) : null,
  };
}
