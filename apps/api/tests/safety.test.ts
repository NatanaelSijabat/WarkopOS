import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { assertDatabaseTargetAllowed } from '../../../scripts/db-safety.mjs';
import { loadLocalEnv } from '../../../scripts/load-env.mjs';
import { verifyConstraints, REQUIRED_INDEXES } from '../../../scripts/db-verify.mjs';
import { db } from './helpers';

type VerifyDb = { $queryRawUnsafe(query: string): Promise<Array<{ name: string }>> };

const saved = {
  DATABASE_URL: process.env.DATABASE_URL,
  NODE_ENV: process.env.NODE_ENV,
  ALLOW_NONLOCAL_DB: process.env.ALLOW_NONLOCAL_DB,
};

function restoreEnv() {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function setEnv(url?: string, confirmation?: string, nodeEnv = 'test') {
  if (url === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = url;
  if (confirmation === undefined) delete process.env.ALLOW_NONLOCAL_DB;
  else process.env.ALLOW_NONLOCAL_DB = confirmation;
  process.env.NODE_ENV = nodeEnv;
}

beforeEach(() => setEnv('file:./test.db'));
afterEach(restoreEnv);

describe('Database target safety guard', () => {
  it('allows a local SQLite file with explicit DATABASE_URL', () => {
    expect(() => assertDatabaseTargetAllowed('test operation')).not.toThrow();
  });

  it('fails immediately when DATABASE_URL is missing', () => {
    setEnv(undefined);
    expect(() => assertDatabaseTargetAllowed('test operation')).toThrow(/DATABASE_URL is required/);
  });

  it('rejects a non-local URL by default without exposing credentials', () => {
    setEnv('postgresql://user:secret-password@localhost/warkop');
    let message = '';
    try {
      assertDatabaseTargetAllowed('test operation');
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message).toContain('ALLOW_NONLOCAL_DB=1');
    expect(message).not.toContain('secret-password');
  });

  it('allows a non-local URL with explicit confirmation outside production', () => {
    setEnv('postgresql://user:secret@localhost/warkop', '1');
    expect(() => assertDatabaseTargetAllowed('test operation')).not.toThrow();
  });

  it('always rejects production, even with confirmation', () => {
    setEnv('postgresql://user:secret@localhost/warkop', '1', 'production');
    let message = '';
    try {
      assertDatabaseTargetAllowed('test operation');
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message).toContain('production');
    expect(message).not.toContain('secret');
  });

  it('rejects invalid confirmation values', () => {
    setEnv('file:./test.db', 'yes');
    expect(() => assertDatabaseTargetAllowed('test operation')).toThrow(/must be exactly "1"/);
  });

  it('rejects malformed database URLs', () => {
    setEnv('not-a-database-url');
    expect(() => assertDatabaseTargetAllowed('test operation')).toThrow(/invalid format/);
  });
});

describe('Local .env bootstrap for database scripts', () => {
  it('loads DATABASE_URL from the working-directory .env when the shell value is absent', () => {
    const dir = mkdtempSync(join(tmpdir(), 'warkop-env-'));
    const previousCwd = process.cwd();
    writeFileSync(join(dir, '.env'), 'DATABASE_URL="file:./from-dotenv.db"\n');
    delete process.env.DATABASE_URL;
    try {
      process.chdir(dir);
      loadLocalEnv();
      expect(process.env.DATABASE_URL ?? '').toBe('file:./from-dotenv.db');
    } finally {
      process.chdir(previousCwd);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not override an explicitly provided DATABASE_URL', () => {
    const dir = mkdtempSync(join(tmpdir(), 'warkop-env-'));
    const previousCwd = process.cwd();
    writeFileSync(join(dir, '.env'), 'DATABASE_URL="file:./from-dotenv.db"\n');
    try {
      process.chdir(dir);
      loadLocalEnv();
      expect(process.env.DATABASE_URL).toBe('file:./test.db');
    } finally {
      process.chdir(previousCwd);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('db-verify fail-fast behavior', () => {
  it('fails when DATABASE_URL is missing', async () => {
    setEnv(undefined);
    await expect(verifyConstraints(db as unknown as VerifyDb)).rejects.toThrow(/DATABASE_URL is required/);
  });

  it('verifies the valid disposable test database read-only', async () => {
    setEnv('file:./test.db');
    expect(await verifyConstraints(db as unknown as VerifyDb)).toEqual(REQUIRED_INDEXES);
  });

  it('fails loudly when an integrity index is absent', async () => {
    const emptyDb: VerifyDb = { $queryRawUnsafe: async () => [] };
    await expect(verifyConstraints(emptyDb)).rejects.toThrow(/Missing integrity indexes/);
  });

  it('fails loudly when an index name exists but its definition is wrong', async () => {
    const wrongDb = {
      $queryRawUnsafe: async () =>
        REQUIRED_INDEXES.map((name) => ({
          name,
          table_name: 'WrongTable',
          definition: `CREATE UNIQUE INDEX ${name} ON WrongTable (id)`,
        })),
    };
    await expect(verifyConstraints(wrongDb as unknown as VerifyDb)).rejects.toThrow(
      /Invalid integrity index definitions/,
    );
  });
});
