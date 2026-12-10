import { spawnSync } from 'node:child_process';

export function parsePgUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    throw new Error('Backup/restore requires a PostgreSQL DATABASE_URL');
  }
  return {
    user: decodeURIComponent(url.username || 'postgres'),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    host: url.hostname,
    port: url.port || '5432',
  };
}

export function disposableDatabases() {
  return new Set(
    (process.env.PG_DISPOSABLE_DBS ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  );
}

export function assertDisposable(name) {
  const allowed = disposableDatabases();
  if (allowed.size === 0) throw new Error('PG_DISPOSABLE_DBS is empty; refusing database mutation');
  if (!allowed.has(name)) throw new Error(`Database "${name}" is not listed as disposable`);
}

export function requireContainer() {
  const container = process.env.PG_CONTAINER;
  if (!container || !/^[A-Za-z0-9_-]+$/.test(container)) {
    throw new Error('PG_CONTAINER must identify the disposable PostgreSQL container');
  }
  const result = spawnSync('docker', ['ps', '--filter', `name=${container}`, '--format', '{{.Image}} {{.Status}}'], {
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error('Unable to inspect the PostgreSQL container');
  const line = result.stdout.trim().split('\n')[0] ?? '';
  if (!line.includes('postgres') || !line.includes('Up')) {
    throw new Error('PostgreSQL container is not running or is not a postgres image');
  }
  return container;
}

/** Runs psql/pg_dump/pg_restore inside the container with the password sent via stdin. */
export function runPgCommand(container, credential, shellCommand, args = []) {
  // shellCommand is a trusted literal from this repository. Credentials are
  // never interpolated into argv; they are read from stdin into PGPASSWORD.
  const script = `IFS= read -r PGPASSWORD; export PGPASSWORD; exec ${shellCommand}`;
  const finalArgs = ['exec', '-i', container, 'sh', '-c', script, 'sh', ...args];
  const result = spawnSync('docker', finalArgs, {
    input: `${credential.password}\n`,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`PostgreSQL command failed: ${(result.stderr || '').trim().split('\n')[0] || 'unknown error'}`);
  }
  return result.stdout;
}

export function runDocker(args) {
  const result = spawnSync('docker', args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`docker ${args[0]} failed: ${(result.stderr || '').trim().split('\n')[0] || 'unknown error'}`);
  }
  return result.stdout;
}
