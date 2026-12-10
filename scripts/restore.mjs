import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assertDatabaseTargetAllowed } from './db-safety.mjs';
import { assertDisposable, parsePgUrl, requireContainer, runDocker, runPgCommand } from './docker-pg.mjs';

const backupFile = resolve(process.env.BACKUP_FILE ?? '');
if (!process.env.BACKUP_FILE || !existsSync(backupFile)) throw new Error('BACKUP_FILE must exist');
const hashFile = backupFile.replace(/\.dump$/, '.sha256');
if (!existsSync(hashFile)) throw new Error('Backup checksum sidecar is missing');
const expectedHash = readFileSync(hashFile, 'utf8').trim().split(/\s+/)[0];
const actualHash = createHash('sha256').update(readFileSync(backupFile)).digest('hex');
if (expectedHash !== actualHash) throw new Error('Backup checksum mismatch');

const targetUrl = process.env.RESTORE_DATABASE_URL;
if (!targetUrl) throw new Error('RESTORE_DATABASE_URL is required');
process.env.DATABASE_URL = targetUrl;
assertDatabaseTargetAllowed('database restore');
const credential = parsePgUrl(targetUrl);
assertDisposable(credential.database);
const container = requireContainer();

const emptyCheck = runPgCommand(
  container,
  credential,
  'psql -U "$1" -d "$2" -Atc "select count(*) from information_schema.tables where table_schema=\'public\'"',
  [credential.user, credential.database],
);
if (emptyCheck.trim() !== '0') {
  throw new Error(`Refusing to restore over a non-empty database (${emptyCheck.trim()} tables)`);
}

const prefix = backupFile.split(/[\\/]/).pop().replace(/[^A-Za-z0-9._-]/g, '_');
const containerPath = `/tmp/restore-${Date.now()}-${prefix}`;
try {
  runDocker(['cp', backupFile, `${container}:${containerPath}`]);
  runPgCommand(
    container,
    credential,
    'pg_restore -U "$1" -d "$2" --no-owner --no-privileges "$3"',
    [credential.user, credential.database, containerPath],
  );
  console.log(JSON.stringify({ ok: true, targetDatabase: credential.database, backupSha256: actualHash }));
} finally {
  try {
    runDocker(['exec', container, 'rm', '-f', containerPath]);
  } catch {
    // Best-effort cleanup of a disposable container temp file.
  }
}
