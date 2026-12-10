import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Opt-in loader for the local root `.env` in Node entrypoints.
 * Prisma CLI/Client load it themselves, but the database safety guard runs
 * before either is imported. Existing process.env values always win so real
 * deployments and `npm test` overrides are unaffected.
 */
export function loadLocalEnv() {
  const path = resolve(process.cwd(), '.env');
  if (!existsSync(path)) return;
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return;
  }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    if (!key || process.env[key] !== undefined) continue;
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}
