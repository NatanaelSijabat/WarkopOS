# WarkopOS Database Architecture

## Official provider

PostgreSQL is the canonical database provider and the only source of versioned, checked-in migrations for deployment-ready environments.

- Authoritative schema: `apps/api/prisma/postgresql/schema.prisma`
- Migration history: `apps/api/prisma/postgresql/migrations/`
- Migration lock: `apps/api/prisma/postgresql/migrations/migration_lock.toml` (`provider = "postgresql"`)
- Generated client output: `apps/api/prisma/generated/postgres/client/` (ignored by Git)
- Command: `npm run db:migrate:pg`

The official migration history contains six migrations in chronological order:
1. `20261210000000_init` — full schema generated from the authoritative PostgreSQL schema.
2. `20261210000001_integrity_constraints` — the three partial unique indexes verified at runtime:
   - `one_open_session_per_table` on `"TableSession"("tableId") WHERE status='OPEN'`
   - `one_open_shift_per_tenant` on `"Shift"("tenantId") WHERE status='OPEN'`
   - `one_pending_payment_per_session` on `"Payment"("tableSessionId") WHERE status='PENDING_VERIFICATION'`
3. `20261210000002_tenant_consistency_fks` — replaces single-column parent FKs with composite `(tenantId, parentId)` FKs and adds tenant-scoped unique indexes.
4. `20261210000003_check_constraints` — CHECK constraints for money, quantity and status allow-lists.
5. `20261210000004_shift_templates_roster` — `ShiftTemplate`, `ShiftTemplateAssignment` and `ShiftRoster` tables, new `Shift` columns, and legacy backfill.
6. `20261210000005_staff_display_name` — `TenantMembership.displayName`, backfill from `User.name`, and `@@unique([tenantId, displayName])`.

No SQLite-specific SQL is present in the PostgreSQL migration history.

## Local SQLite workflow

SQLite remains a local-only development convenience. It is **not** an official migration target and must not be described as equivalent to PostgreSQL.

- Local schema: `apps/api/prisma/schema.prisma` (`provider = "sqlite"`)
- Local migration history: `apps/api/prisma/migrations/` with `migration_lock.toml` (`provider = "sqlite"`)
- Default generated client: `@prisma/client` in `node_modules`
- Local initialization: `npm run db:setup` → `db:generate` → `db:push` → optional `db:seed`
- `db:push` is a local schema synchronization step; it is not a versioned migration and must not be used for production or shared environments.

The two migration directories are never mixed. Prisma is always invoked with an explicit `--schema` path.

## Generated clients and runtime selection

`apps/api/src/db.ts` selects the generated client from `DATABASE_URL`:

- `file:` URL → default SQLite client from `@prisma/client`.
- Any other URL → PostgreSQL client from `apps/api/prisma/generated/postgres/client/index.js`.

Generate the PostgreSQL client with `npm run db:generate:pg` before running PostgreSQL-dependent application tests. Generate the SQLite client with `npm run db:generate`.

## Safety guard

All database scripts call `scripts/db-safety.mjs` before Prisma is constructed:

- `DATABASE_URL` must be explicitly supplied in the shell.
- `NODE_ENV=production` is always rejected in this stage.
- Non-local URLs require `ALLOW_NONLOCAL_DB=1`; any other value is rejected.
- Errors name the blocked operation and never include credentials.
- `db-verify` and `db-constraints` dynamically import Prisma only after the guard passes.

These scripts are for local validation only. They are explicitly prohibited on production databases.

## Fresh environment initialization

PostgreSQL:

```powershell
$env:DATABASE_URL = '<non-production postgresql:// URL>'
$env:ALLOW_NONLOCAL_DB = '1'
$env:NODE_ENV = 'test'
npm run db:migrate:pg
npm run db:verify
```

SQLite local development:

```powershell
$env:DATABASE_URL = 'file:./dev.db'
npm run db:setup
npm test
```

## Schema changes

Any future schema change must be made in both schemas if it applies to both providers. PostgreSQL changes require a new checked-in migration under `apps/api/prisma/postgresql/migrations/`. SQLite changes must remain under `apps/api/prisma/migrations/` and are local-only. Never edit an applied migration; add a new one.

## Existing databases

Existing databases created with `db push` lack a `_prisma_migrations` history. Do not run `migrate deploy` against them. Fresh PostgreSQL databases should always be initialized through `db:migrate:pg`.
