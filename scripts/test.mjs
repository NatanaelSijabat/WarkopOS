import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';

// test.db is a disposable artifact. Recreate it so schema changes that add
// unique constraints never collide with stale rows from a previous run.
for (const suffix of ['', '-journal', '-wal', '-shm']) {
  rmSync(`apps/api/prisma/test.db${suffix}`, { force: true });
}

const env = { ...process.env, DATABASE_URL: 'file:./test.db', NODE_ENV: 'test' };
const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32', env });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run('node', ['scripts/prisma-safe.mjs', 'db', 'push', '--schema', 'apps/api/prisma/schema.prisma', '--skip-generate']);
run('node', ['scripts/db-constraints.mjs']);
run('node', ['scripts/db-verify.mjs']);
run('bun', ['test', 'apps/api/tests']);
