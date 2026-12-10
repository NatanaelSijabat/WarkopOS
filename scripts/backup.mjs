import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, chmodSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { assertDatabaseTargetAllowed } from './db-safety.mjs';
import { assertDisposable, parsePgUrl, requireContainer, runDocker, runPgCommand } from './docker-pg.mjs';

assertDatabaseTargetAllowed('database backup');
const credential = parsePgUrl(process.env.DATABASE_URL);
assertDisposable(credential.database);
const container = requireContainer();

const backupDir = resolve(process.env.BACKUP_DIR ?? 'backups');
mkdirSync(backupDir, { recursive: true, mode: 0o700 });

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const name = process.env.BACKUP_NAME ?? `warkopos-${credential.database}-${stamp}`;
if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Error('BACKUP_NAME contains invalid characters');
const destination = resolve(backupDir, `${name}.dump`);
const hashPath = resolve(backupDir, `${name}.sha256`);
const metaPath = resolve(backupDir, `${name}.meta.json`);
for (const file of [destination, hashPath, metaPath]) {
  if (existsSync(file)) throw new Error(`Refusing to overwrite existing file: ${file}`);
}

const tempName = `backup-${randomBytes(8).toString('hex')}.dump`;
const containerPath = `/tmp/${tempName}`;
try {
  runPgCommand(
    container,
    credential,
    'pg_dump -U "$1" -d "$2" -Fc -Z0 -f "$3"',
    [credential.user, credential.database, containerPath],
  );
  const listing = runDocker(['exec', container, 'pg_restore', '-l', containerPath]);
  if (listing.split('\n').filter((line) => line.trim()).length < 10) {
    throw new Error('Backup listing is unexpectedly small');
  }
  runDocker(['cp', `${container}:${containerPath}`, destination]);
  chmodSync(destination, 0o600);
  const bytes = readFileSync(destination);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const meta = {
    createdAt: new Date().toISOString(),
    sourceDatabase: credential.database,
    engine: runDocker(['exec', container, 'pg_dump', '--version']).trim(),
    format: 'pg_dump custom (-Fc)',
    bytes: bytes.length,
    sha256,
  };
  writeFileSync(hashPath, `${sha256}  ${name}.dump\n`, { mode: 0o600 });
  writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, { mode: 0o600 });
  chmodSync(hashPath, 0o600);
  chmodSync(metaPath, 0o600);
  console.log(JSON.stringify({ ok: true, file: destination, sha256, bytes: bytes.length }));
} finally {
  try {
    runDocker(['exec', container, 'rm', '-f', containerPath]);
  } catch {
    // Best-effort cleanup of a disposable container temp file.
  }
}
