/**
 * Shared guard for every local database workflow. It runs before Prisma is
 * constructed or any SQL is executed. Production migrations are not supported
 * in this stage, even with an explicit non-local confirmation.
 */
import { loadLocalEnv } from './load-env.mjs';

// Prisma loads .env itself, but this guard runs first. Load it explicitly here;
// already-set process.env values (including npm test overrides) still win.
loadLocalEnv();
const SQLITE_URL = /^file:(?:\.{1,2}\/|\/|[A-Za-z]:[\\/])[^\s]+$/;
const NONLOCAL_URL = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s]+$/;

export function assertDatabaseTargetAllowed(operation = 'database operation') {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(`BLOCKED ${operation}: DATABASE_URL is required`);

  if (process.env.NODE_ENV === 'production') {
    throw new Error(`BLOCKED ${operation}: production database operations are not supported in this stage`);
  }

  const confirmation = process.env.ALLOW_NONLOCAL_DB;
  if (confirmation !== undefined && confirmation !== '1') {
    throw new Error(`BLOCKED ${operation}: ALLOW_NONLOCAL_DB must be exactly "1" when set`);
  }

  if (SQLITE_URL.test(url)) return { url, local: true };
  if (NONLOCAL_URL.test(url)) {
    if (confirmation !== '1') {
      throw new Error(`BLOCKED ${operation}: non-local DATABASE_URL requires ALLOW_NONLOCAL_DB=1`);
    }
    return { url, local: false };
  }
  throw new Error(`BLOCKED ${operation}: DATABASE_URL has an invalid format`);
}
