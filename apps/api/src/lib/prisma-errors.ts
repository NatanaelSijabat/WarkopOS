/**
 * Prisma error classes belong to the generated client that threw them.
 * Production uses a separately generated PostgreSQL client while callers
 * import `@prisma/client`, so `instanceof` silently fails there. Detect known
 * request errors from their stable runtime shape instead.
 */
export function prismaKnownErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const candidate = error as { name?: unknown; code?: unknown };
  if (candidate.name !== 'PrismaClientKnownRequestError') return undefined;
  return typeof candidate.code === 'string' ? candidate.code : undefined;
}

export function isPrismaCode(error: unknown, code: string): boolean {
  return prismaKnownErrorCode(error) === code;
}
