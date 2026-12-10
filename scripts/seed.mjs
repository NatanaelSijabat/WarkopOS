import { spawnSync } from 'node:child_process';
import { assertDatabaseTargetAllowed } from './db-safety.mjs';

assertDatabaseTargetAllowed('seed demo data');

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed demo data in production.');
  process.exit(1);
}

const env = { ...process.env, ALLOW_DEMO_SEED: '1' };
const result = spawnSync('bun', ['apps/api/src/seed.ts'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env,
});
process.exit(result.status ?? 1);
