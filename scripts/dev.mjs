import { spawn } from 'node:child_process';

const processes = [
  { name: 'api', command: 'bun', args: ['--watch', 'src/index.ts'], cwd: 'apps/api' },
  { name: 'web', command: 'npx', args: ['next', 'dev', '-p', '3300'], cwd: 'apps/web' },
];

const children = processes.map(({ name, command, args, cwd }) => {
  const child = spawn(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  child.on('exit', (code) => console.log(`[${name}] exited with ${code}`));
  return child;
});

function shutdown() {
  for (const child of children) child.kill();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
