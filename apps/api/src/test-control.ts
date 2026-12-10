/**
 * Test instrumentation state. Production modules only read these values;
 * setters live here rather than in runtime service modules and refuse to run
 * outside the test environment.
 */
type SessionLockHook = (sessionId: string, operation: string) => Promise<void>;

let versionOverride: number | null = null;
let sessionLockHook: SessionLockHook | null = null;

function assertTestEnv(): void {
  if (process.env.NODE_ENV !== 'test') throw new Error('Test controls are only available in test mode');
}

export function getOrderVersionOverride(): number | null {
  return versionOverride;
}

export function setOrderStatusTransitionVersionOverride(version: number | null): void {
  assertTestEnv();
  versionOverride = version;
}

export function getSessionLockTestHook(): SessionLockHook | null {
  return sessionLockHook;
}

export function setSessionLockTestHook(hook: SessionLockHook | null): void {
  assertTestEnv();
  sessionLockHook = hook;
}

export function resetTestControls(): void {
  assertTestEnv();
  versionOverride = null;
  sessionLockHook = null;
}
