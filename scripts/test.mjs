import { spawnSync } from 'node:child_process';

const env = { ...process.env, DATABASE_URL: 'file:./test.db', NODE_ENV: 'test' };
const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32', env });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run('node', ['scripts/prisma-safe.mjs', 'db', 'push', '--schema', 'apps/api/prisma/schema.prisma', '--skip-generate']);
run('node', ['scripts/db-constraints.mjs']);
run('node', ['scripts/db-verify.mjs']);
run('bun', ['test', 'apps/api/tests']);
