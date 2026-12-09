-- Remediation Sprint 1: database-level integrity constraints.
-- SQLite and PostgreSQL both support partial unique indexes with this syntax.
-- Applied idempotently by scripts/db-constraints.mjs for local development and tests.

CREATE UNIQUE INDEX IF NOT EXISTS "one_open_session_per_table"
  ON "TableSession" ("tableId") WHERE "status" = 'OPEN';

CREATE UNIQUE INDEX IF NOT EXISTS "one_open_shift_per_tenant"
  ON "Shift" ("tenantId") WHERE "status" = 'OPEN';

CREATE UNIQUE INDEX IF NOT EXISTS "one_pending_payment_per_session"
  ON "Payment" ("tableSessionId") WHERE "status" = 'PENDING_VERIFICATION';
