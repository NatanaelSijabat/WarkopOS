/** Selects the generated Prisma Client matching DATABASE_URL. */
export async function createPrismaClient() {
  const url = process.env.DATABASE_URL ?? '';
  if (url.startsWith('file:')) {
    const { PrismaClient } = await import('@prisma/client');
    return new PrismaClient();
  }
  const clientUrl = new URL('../apps/api/prisma/generated/postgres/client/index.js', import.meta.url);
  const { PrismaClient } = await import(clientUrl.href);
  return new PrismaClient();
}
