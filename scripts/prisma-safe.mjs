import { spawnSync } from 'node:child_process';
import { assertDatabaseTargetAllowed } from './db-safety.mjs';

const args = process.argv.slice(2);
assertDatabaseTargetAllowed(`prisma ${args.join(' ')}`);

const result = spawnSync('npx', ['prisma', ...args], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
