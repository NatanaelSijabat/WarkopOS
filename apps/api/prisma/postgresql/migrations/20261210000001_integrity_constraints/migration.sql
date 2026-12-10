-- Official WarkopOS integrity constraints.
-- Partial unique indexes are valid PostgreSQL DDL and are part of this
-- checked-in migration history. Do not apply these to the SQLite history separately.

CREATE UNIQUE INDEX IF NOT EXISTS "one_open_session_per_table"
  ON "TableSession" ("tableId") WHERE "status" = 'OPEN';

CREATE UNIQUE INDEX IF NOT EXISTS "one_open_shift_per_tenant"
  ON "Shift" ("tenantId") WHERE "status" = 'OPEN';

CREATE UNIQUE INDEX IF NOT EXISTS "one_pending_payment_per_session"
  ON "Payment" ("tableSessionId") WHERE "status" = 'PENDING_VERIFICATION';
