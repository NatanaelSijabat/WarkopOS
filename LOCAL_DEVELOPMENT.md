# WarkopOS — Local Development

This is a local, zero-budget build of the MVP described in `docs/04-prd-mvp.md`. It is **not** a validated pilot deployment. See `BUILD_STATUS.md` for test evidence and limitations.

## Prerequisites

- Node 20+ and npm
- Bun 1.3+ (runs the API and test suite)

## Setup

```powershell
npm install
npm run db:setup      # generate Prisma client, create local SQLite DB, seed demo data
npm run dev           # API on :8787, web on :3300
```

Open http://localhost:3300.

Node database scripts load the root `.env` automatically (`scripts/load-env.mjs`) before the safety guard runs; explicitly exported environment variables take precedence.

- Customer flow: `/t/demo-table-token-01`
- Staff logins: `owner@warkop.demo`, `cashier@warkop.demo`, `waiter@warkop.demo`, `kitchen@warkop.demo`
- Password for all demo users: `password123`
- Tenant B (isolation checks): `owner@kopi.demo` / `password123`, table token `beta-table-token-01`

## Checks

```powershell
npm run typecheck     # TypeScript strict, API + web
npm test              # creates test.db, applies + verifies integrity constraints, runs the integration suite
npm run build         # production Next.js build
npm run db:verify     # checks that all three integrity indexes exist
```

## Architecture decisions for this build

| Topic | Decision | Status |
|---|---|---|
| Runtime | Hono on Bun for API, Next.js 15 + React 19 + Tailwind for web | IMPLEMENTED |
| Database | Prisma with SQLite locally; schema kept PostgreSQL-portable | IMPLEMENTED locally; PostgreSQL migration PROPOSED |
| Tenancy | `tenant_id` on every owned table; tenant resolved from session membership or public token; guarded routes | IMPLEMENTED |
| Money | Integer IDR; totals recomputed server-side from menu price snapshots | IMPLEMENTED |
| Payments | Cash recorded PAID with change; static QRIS always PENDING until cashier verifies | IMPLEMENTED |
| Idempotency | Unique `(tenant_id, idempotency_key)` on orders and payments | IMPLEMENTED |
| Audit | AuditLog written in the same transaction as financial/privileged changes | IMPLEMENTED |
| Time | UTC storage; tenant-configured timezone used in reports and UI; configurable cutoff | IMPLEMENTED (default timezone still unvalidated) |
| Realtime | 5–8 second polling with authoritative refetch | IMPLEMENTED |
| Offline | Not supported; UI shows retry/error states | IMPLEMENTED (no offline claim) |
| CSRF | Double-submit cookie/header + Origin check; web client sends the header automatically | IMPLEMENTED |
| Concurrency | Partial unique indexes for OPEN session/shift and pending payment; versioned order transitions | IMPLEMENTED on SQLite; PostgreSQL lock path not exercised locally |

## Deliberately deferred / unvalidated

- Split bills and partial payments; cancellation after any recorded/pending payment is blocked until an audited refund flow is designed and approved.
- Automated QRIS confirmation; screenshots are never authoritative.
- Inventory, payroll, loyalty, delivery, accounting, multi-branch analytics.
- Production hosting, backup/restore rehearsal, owner/staff acceptance, pilot agreement.
- `TRUST_PROXY` must stay 0 unless deployed behind a proxy that overwrites `X-Forwarded-For`.
- Demo seed is refused unless `ALLOW_DEMO_SEED=1` and `NODE_ENV !== 'production'`; use `npm run db:seed` only.

## Database lifecycle

- Existing local DBs created with `db push`: `npm run db:generate` → `npm run db:push` → optional `npm run db:seed`.
- Fresh DBs using canonical Prisma migrations: `npm run db:generate` → `npm run db:migrate` → optional `npm run db:seed`.
- Shift model (`20261210000004_shift_templates_roster`): owner-only open/close, one OPEN shift per tenant, a cashier PIC for the drawer, a roster of all staff, and shift templates for work hours. New payments are rejected while no shift is open; seed helpers create an active shift so the integration suite works.
- Large lists use cursor pagination (`?cursor=` + `?limit=`, response `nextCursor`) on audit, payments, orders, and shift history. UI tables use page-size controls or Prev/Next; the live ACTIVE order queue is intentionally unpaginated.
- Staff names are stored per membership as `displayName` and are unique per tenant (`20261210000005_staff_display_name`); email remains globally unique. `npm test` recreates the disposable `test.db` each run so schema-level unique constraints never collide with stale rows.
- Tenant composite FKs (`20261210000002_tenant_consistency_fks` in both histories) require child rows to reference same-tenant parents. Existing `db push` SQLite DBs have no migration history: run once `node scripts/prisma-safe.mjs db push --schema apps/api/prisma/schema.prisma --accept-data-loss` followed by `npm run db:push`, or recreate the disposable database. The disposable `test.db` can simply be removed and recreated by `npm test`.
- Money/status CHECK-equivalent rules (`20261210000003_check_constraints` in both histories) are enforced by real CHECK constraints on PostgreSQL and by BEFORE INSERT/UPDATE triggers on SQLite (`scripts/check-triggers.sql`, applied by `db:push`/`npm test` through `db-constraints.mjs`).
- Each history has its own `migration_lock.toml` matching its provider (`sqlite` / `postgresql`); never mix histories.
- `npm run db:verify` must report all three partial unique indexes; it is also executed by `npm test` and `db:push`.
- Official database architecture is documented in `docs/15-database-architecture.md`. PostgreSQL is canonical; SQLite is local-only.
- Backup/restore and operational procedures are documented in `docs/16-backup-restore-and-operations.md`. Local validation commands are `npm run db:backup`, `npm run db:restore`, `npm run db:rehearsal:seed`, and `npm run db:rehearsal:verify`; they are prohibited on production or shared databases.
- Browser E2E uses installed Chrome via CDP: `node scripts/browser-e2e.mjs` with `DATABASE_URL`, `ALLOW_NONLOCAL_DB=1`, `NODE_ENV=test`, `PG_CONTAINER`, and `PG_DISPOSABLE_DBS` set to a dedicated disposable DB. No new dependency is installed.
- Role guides and acceptance records are in `docs/17-user-acceptance-testing.md`, `docs/18-operational-user-guide.md`, and `docs/19-known-usability-issues.md`. Real owner/staff acceptance remains BLOCKED until authorized participants are available.
- PostgreSQL: `npm run db:generate:pg` then `npm run db:migrate:pg` applies the checked-in PostgreSQL migration history under `apps/api/prisma/postgresql/migrations/`.
- Database scripts share `scripts/db-safety.mjs`: a missing `DATABASE_URL` fails immediately; a non-local URL is rejected unless `ALLOW_NONLOCAL_DB=1`; any value other than exactly `1` is rejected; `NODE_ENV=production` is always blocked in this stage. Guard errors never include credentials.
- `db:push`, `db:migrate`, `db-constraints`, `db-verify`, `db:seed`, and `npm test` all use the same guard. Production migrations are not implemented or supported in this stage.
- The M-6 test uses `setOrderStatusTransitionVersionOverride` only in `NODE_ENV=test`; it is reset in shared test reset, `afterEach`, and test `finally` blocks. It remains exported from a runtime module (see BUILD_STATUS §13) — do not call it outside tests.
- PostgreSQL runtime verification was performed on a disposable local PostgreSQL 17.11 container. The Stage 1.3 defects and Stage 1.5 conditions were fixed and retested: **16/16 PostgreSQL tests pass** (BUILD_STATUS §§15–16). Production migrations remain unsupported and no pilot readiness is implied.
- Test-only hooks live in `apps/api/src/test-control.ts`; production services import passive getters only. Setters refuse to run outside `NODE_ENV=test` and are reset between tests.
- To run the PostgreSQL-only suite against a disposable database: set `DATABASE_URL` to that database, `ALLOW_NONLOCAL_DB=1`, `NODE_ENV=test`, `WARKOP_PG_VALIDATION=1`, generate a PostgreSQL Prisma Client from a PostgreSQL schema copy, then `bun test apps/api/tests/postgres.test.ts`. Restore the SQLite client afterward with `npm run db:generate`.
- Both migration histories are checked in (SQLite local-only under `apps/api/prisma/migrations/`, PostgreSQL canonical under `apps/api/prisma/postgresql/migrations/`). Production migrations remain unsupported.
