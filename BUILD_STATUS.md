# WarkopOS Build Status

Status labels: **PROPOSED**, **APPROVED**, **IMPLEMENTED**, **TESTED**, **VERIFIED**, **BLOCKED**.
Writing code does not validate customer requirements. The pilot owner has **not** been approached; no owner/staff acceptance has been obtained.

## 1. Starter Kit documents read

The "WarkopOS-Starter-Kit" is this repository root (there is no separate `WarkopOS-Starter-Kit/` directory). All files were read:

- [x] `README.md`
- [x] `AGENTS.md`
- [x] `docs/00-product-status.md`
- [x] `docs/01-core-prompt.md`
- [x] `docs/02-product-vision.md`
- [x] `docs/03-discovery-plan.md`
- [x] `docs/04-prd-mvp.md`
- [x] `docs/05-user-flows.md`
- [x] `docs/06-technical-architecture.md`
- [x] `docs/07-data-model.md`
- [x] `docs/08-api-contract-outline.md`
- [x] `docs/09-security-and-operations.md`
- [x] `docs/10-roadmap-and-delivery.md`
- [x] `docs/11-business-model.md`
- [x] `docs/12-pilot-plan-and-agreement-checklist.md`
- [x] `docs/13-qa-test-plan.md`
- [x] `docs/14-ai-task-prompts.md`

Status: **IMPLEMENTED** (reading complete). Product rules below remain PROPOSED assumptions unless explicitly confirmed by the founder.

## 2. Repository architecture

### Before changes
Single Git commit (`92da6a9 initial project`), only README/AGENTS/docs. No application code or dependencies. Nothing to preserve or overwrite.

### After changes
npm workspace monorepo, TypeScript strict mode (no `any` in application code):

- `apps/api` — Hono on Bun. Zod boundary validation, Prisma ORM, SQLite local database, scrypt password hashing, signed-random session tokens (hashed at rest), httpOnly SameSite=Lax cookies, origin/CSRF check, in-memory public rate limit, structured JSON errors with request IDs.
- `apps/web` — Next.js 15 App Router, React 19, Tailwind CSS with design tokens. Client pages consume the API through a same-origin Next rewrite (`/api/*`), so cookies stay first-party.
- `scripts/dev.mjs`, `scripts/test.mjs` — cross-platform dev and test entrypoints.
- Money is integer IDR; totals are always recomputed server-side from authoritative menu prices/snapshots; financial transitions use Prisma transactions; idempotency keys are tenant-scoped unique constraints.
- UTC storage; business-date helpers apply tenant timezone (`Asia/Jakarta` default) and configurable cutoff.

Status: **IMPLEMENTED**, **TESTED** (typecheck/build/integration), **VERIFIED** for the specific scenarios listed in §7 only.

## 3. Authorization / approval gate

Repository `AGENTS.md` requires explicit approval before edits, dependency installs, and local checks. The founder's task directive explicitly authorized proceeding directly to coding, installing dependencies where necessary, and running local development checks. Treated as approval for **local implementation only**. It does not authorize deployment, production migrations, purchases, Git history changes, or claiming customer validation.

## 4. Implemented modules

| Phase | Module | Status |
|---|---|---|
| A | Project structure, Prisma schema, tenant model | IMPLEMENTED, TESTED |
| A | Authentication, memberships, roles, owner-guard | IMPLEMENTED, TESTED |
| A | Audit log written inside transactions for privileged/financial changes | IMPLEMENTED, TESTED |
| B | Business profile, settings (timezone/cutoff/QRIS config) | IMPLEMENTED |
| B | Tables, opaque QR tokens, rotate/revoke, table states | IMPLEMENTED, TESTED |
| B | Menu categories/items, availability toggle, price archive, snapshots | IMPLEMENTED, TESTED |
| B | Table sessions, customer QR ordering, waiter-assisted ordering | IMPLEMENTED, TESTED |
| B | Order status state machine with permissions + audit | IMPLEMENTED, TESTED |
| C | Kitchen/waiter queue, polling, waiter calls | IMPLEMENTED |
| C | Consolidated bills, cash payment + change, static QRIS pending | IMPLEMENTED, TESTED |
| C | QRIS manual verification/rejection, duplicate protection, payment history | IMPLEMENTED, TESTED |
| C | Session close when balance settled | IMPLEMENTED, TESTED |
| D | Owner overview, sales/menu-performance/shift/reconciliation reports | IMPLEMENTED, TESTED (partially — see §8) |
| D | Shifts open/close, expected cash, variance, unsettled bills | IMPLEMENTED, TESTED |
| D | Staff membership/role management, settings, audit UI | IMPLEMENTED |
| E | Responsive customer/staff/cashier/owner UI, loading/empty/error states | IMPLEMENTED |
| E | Automated integration tests (14) incl. tenant isolation + financial integrity | IMPLEMENTED, TESTED |
| E | Backup/restore rehearsal, browser E2E, security review, pilot acceptance | BLOCKED / not performed |

## 5. Files created or modified

### Root
`package.json`, `package-lock.json`, `tsconfig` via per-app configs, `.gitignore`, `.env`, `.env.example`, `BUILD_STATUS.md`, `LOCAL_DEVELOPMENT.md`, `scripts/dev.mjs`, `scripts/test.mjs`.

### API
`apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/.env`, `apps/api/prisma/schema.prisma`, `apps/api/src/{config,db,http,audit,schemas,seed,index}.ts`, `apps/api/src/lib/{crypto,errors,money,time}.ts`, `apps/api/src/routes/{auth,public,staff,cashier,owner}.ts`, `apps/api/src/services/{sessions,orders,billing,payments,shifts,reports}.ts`, `apps/api/tests/{helpers,mvp.test}.ts`.

### Web
`apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/next-env.d.ts`, `apps/web/next.config.ts`, `apps/web/postcss.config.js`, `apps/web/tailwind.config.ts`, `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, `apps/web/app/page.tsx`, `apps/web/app/login/page.tsx`, `apps/web/app/t/[token]/page.tsx`, `apps/web/app/o/[token]/page.tsx`, `apps/web/app/(app)/layout.tsx`, `apps/web/components/{AppShell,ui}.tsx`, `apps/web/lib/api.ts`, and ten role pages under `apps/web/app/(app)/` (`dashboard`, `orders`, `tables`, `bills`, `menu`, `admin/tables`, `reports`, `staff`, `settings`, `audit`).

Generated/ignored local files: `apps/api/prisma/dev.db`, `apps/api/prisma/test.db`, `apps/web/tsconfig.tsbuildinfo`, `node_modules/`, `.next/`. No Starter Kit document was edited.

## 6. Commands executed and actual results

| Command | Result |
|---|---|
| `npm install --no-audit --no-fund` | Added 146 packages, exit 0 |
| `npx prisma generate --schema apps/api/prisma/schema.prisma` | Prisma Client 6.19.3 generated, exit 0 |
| `DATABASE_URL=file:./dev.db npx prisma db push --schema … --skip-generate` | SQLite `dev.db` created and in sync, exit 0 |
| `bun apps/api/src/seed.ts` | Demo data seeded, printed demo accounts/tokens, exit 0 |
| `npx tsc -p apps/api/tsconfig.json --noEmit` | No errors, exit 0 |
| `npx tsc -p apps/web/tsconfig.json --noEmit` | No errors, exit 0 |
| `npm run build --workspace @warkopos/web` | Next.js 15.5.29 production build compiled, 15 pages generated, exit 0 |
| `npm test` | Prisma test DB in sync; `bun test`: **14 pass, 0 fail, 62 expect() calls**, exit 0 |
| Live API smoke: `/health`, menu, order, idempotent resubmit, status, login, cashier bills, QRIS create/verify/repeat, cross-tenant deny | All expected results: total `24000` from tampered `total: 1`; second submit returned same order; QRIS `PENDING_VERIFICATION` → `PAID`; repeat verify `idempotent: true`; cross-tenant `403` |
| Live web smoke: `/`, `/login`, `/t/demo-table-token-01`, `/dashboard`, `/api/...` rewrite | All HTTP 200 |
| Final re-check after security/settings edits: `npm run typecheck`, `npm test`, `npm run build` | All exit 0; 14/14 tests pass; Next build succeeds (only a harmless Node deprecation warning from the test launcher's `shell` option) |

No production migration, deployment, push, or purchase was performed.

## 7. Test evidence (executed, not fabricated)

`apps/api/tests/mvp.test.ts` covers:
1. Valid QR resolves correct tenant/table; invalid and revoked tokens rejected (FR-01).
2. Unavailable item visible but cannot be ordered (FR-02).
3. Tampered client total ignored; server price 12,000 × 2 = 24,000 (FR-03).
4. Additional order appends to the same session; history preserved (FR-04).
5. Order transitions validated; invalid `SUBMITTED → SERVED` rejected with 409; audit row written (FR-05).
6. QRIS stays `PENDING_VERIFICATION` with non-zero balance; waiter cannot verify (403); cashier verify → PAID; repeat verify idempotent; only one payment row (FR-06/FR-08).
7. Cash underpayment rejected (400); cash 30,000 for 24,000 produces 6,000 change; session closes and table becomes AVAILABLE (FR-07).
8. Second shift open rejected (409); shift close computes expected cash/variance and flags unsettled 24,000 bill (FR-09).
9. Menu price change does not rewrite historical order item snapshot (24,000 stays).
10. Report collected revenue matches payment ledger; cashier is denied owner reports (403).
11. Cross-tenant membership switch denied (403); cross-tenant menu item rejected (400); public menu leaks no tenant B data (FR-10/FR-11).

A real defect was found and fixed during testing: cashiers could initially read `/api/owner/reports/sales`; an `ownerGuard` middleware now restricts the whole owner surface to OWNER/MANAGER. Re-run: 14/14 pass.

## 8. Known bugs, limitations, and risks

### Technical
- Local database is SQLite, not PostgreSQL. No local PostgreSQL/container daemon was available. Schema avoids native enums/Json so a PostgreSQL port is straightforward but **not yet performed or tested**.
- No browser-driven E2E test (Playwright/Cypress). UI behavior was checked via HTTP rendering and API integration tests, not by clicking in a real browser.
- Polling (5–8s) instead of realtime; no WebSocket/SSE.
- `allowSplitPayment` is stored but deliberately unused; `allowOrderBeforeAcceptance` is stored but does not change the workflow.
- Menu-performance report attributes items from all orders in sessions with a paid payment in the range; this is an approximation of "paid order items" and needs owner confirmation.
- CSRF defense is SameSite cookie + Origin allowlist; no per-form CSRF token.
- Demo table tokens are readable strings for development convenience, not high entropy. Production onboarding must generate 32-byte random tokens (owner table creation already does).
- No backup/restore rehearsal, monitoring, error-reporting service, or incident process.
- Session secret in `.env` is a local development value; must be replaced before any shared use.

### Product / business — unvalidated assumptions (never mark VERIFIED)
1. Customers will scan the table QR and self-order.
2. One open tab per table; implemented as reuse of the open session.
3. Split bills / partial payments deferred.
4. `ACCEPTED` step retained as configurable default.
5. Anonymous customer ordering.
6. Static QRIS always requires cashier verification via merchant channel; screenshots are never authoritative.
7. `Asia/Jakarta` timezone and 00:00 business-day cutoff are defaults only; overnight shift reporting needs owner confirmation.
8. Manual availability toggling, no inventory deduction.
9. Owner reporting needs, willingness to pay, and pricing hypotheses are unvalidated.
10. No offline mode is claimed or implemented.
11. Owner has not agreed to a pilot; no pilot agreement, staff training, or acceptance tests exist.

## 9. Next implementation task

Phase E continuation: add browser-level E2E coverage for customer → waiter → kitchen → cashier → owner, then prepare a PostgreSQL migration/backup-restore plan. Both remain local-only until the founder approves; pilot launch remains **BLOCKED** on owner permission and discovery.

---

## 11. Remediation Sprint 1/2/3 (2026-12-09)

All three sprints from the remediation directive were implemented locally. No deployment, push, Git-history change, production access, or purchase occurred.

### Finding-by-finding status

| Finding | Status | Implementation / test evidence |
|---|---|---|
| H-1 | IMPLEMENTED, TESTED | `apps/api/src/routes/auth.ts`: trusted-IP + normalized email throttling, progressive backoff, uniform 401 for unknown/inactive/bad password, dummy scrypt verification, demo-email rejection in production, expired-session cleanup. Tests: backoff, identical messages, reset after success. |
| H-2 | IMPLEMENTED, TESTED | `apps/api/src/services/orders.ts`: cancellation blocked when session has PAID or PENDING_VERIFICATION payments; no refund flow invented. `apps/api/src/services/payments.ts`: `closeSession` rejects overage. Tests: cancel after cash, cancel while QRIS pending. |
| M-7 | IMPLEMENTED, TESTED | `verifyPayment` re-locks session and rechecks authoritative totals; rejects stale bill state. Test: verification after simulated cancellation returns 409. |
| H-3 | IMPLEMENTED, TESTED | Partial unique index on pending payments (`migration.sql`) + `FOR UPDATE` lock path for PostgreSQL + tenant/idempotency checks. Test: concurrent QRIS creation → one 201, one 409. |
| M-5 | IMPLEMENTED, TESTED | Partial unique indexes for one OPEN session/table and one OPEN shift/tenant; create races reconciled in `sessions.ts` / `shifts.ts`. Tests: concurrent orders → one session; concurrent shift opens → one winner. |
| M-6 | IMPLEMENTED, TESTED | `Order.version` precondition via `updateMany` in `changeOrderStatus`. Test: concurrent transitions keep monotonic version/audit. |
| H-4 | IMPLEMENTED, TESTED | `reports.ts` uses `tenant.timezone`; web `dateTime/today` use tenant timezone set by `AppShell` and customer menu. Tests: Jakarta vs UTC boundary, report timezone. |
| M-1 | IMPLEMENTED | `lib/access.ts`: `TRUST_PROXY`-gated `X-Forwarded-For`; rate limits on menu, orders, status, waiter calls, login. |
| M-2 / L-3 | IMPLEMENTED | Public responses no longer expose internal table/order IDs; owner table-create response no longer leaks `publicTokenHash`. |
| M-3 | IMPLEMENTED, TESTED | Role guards added to all cashier/staff read routes. Test: kitchen/waiter denied financial reads. |
| M-4 | IMPLEMENTED, TESTED | Admin writes and audit rows now share transactions; audit added for table/category/menu-item create/update and waiter calls. Test: menu price change audit snapshot. |
| M-8 | IMPLEMENTED, TESTED | Payload hashes for order/payment idempotency; deterministic HMAC-derived status token regenerated on retry. Tests: same-key/same-payload retry, same-key/different-payload 409 for both orders and payments. |
| M-9 | IMPLEMENTED | Customer page restores prior order-status link from localStorage with explicit clear action. |
| M-10 | IMPLEMENTED | `hono/logger` replaced by structured logger that redacts table and order capability tokens from paths. |
| M-11 | IMPLEMENTED | Double-submit CSRF cookie + `x-csrf-token` header for all unsafe authenticated requests; Origin check retained. Frontend sends header automatically. |
| M-12 | IMPLEMENTED | Demo seed refuses to run unless `ALLOW_DEMO_SEED=1` and `NODE_ENV !== 'production'`; `npm run db:seed` wrapper supplies the flag locally. |
| M-13 | IMPLEMENTED (partial) | `GET /openapi.json` contract and runtime response validation for login, public menu/order status, cashier bills, sales report, audit. Other endpoints are not response-validated. |
| L-1 | IMPLEMENTED | Removed inert settings (`singleOpenSessionPerTable`, `allowOrderBeforeAcceptance`, `allowSplitPayment`), unused helpers and UI toggles. |
| L-2 | IMPLEMENTED | Report `transactionCount` now counts payments; UI label changed to “Pembayaran”. |
| L-4 | IMPLEMENTED | `apps/web/lib/api.ts` guards JSON parsing and raises `INVALID_RESPONSE`. |
| L-5 | IMPLEMENTED, TESTED | Expired session cleanup on login; `POST /auth/change-password` revokes all sessions. Test: old session 401 after change. |
| L-9 | IMPLEMENTED | `lib/env.ts` startup validation for DATABASE_URL, production secret length, demo seed flag, TRUST_PROXY range, timezone. |

### Commands and actual results (remediation)

| Command | Result |
|---|---|
| `npx prisma generate --schema apps/api/prisma/schema.prisma` | exit 0; client regenerated with `version` and payload-hash fields |
| `DATABASE_URL=file:./dev.db npx prisma db push --schema … --skip-generate` | in sync, exit 0 (no data loss; new fields have defaults) |
| `node scripts/db-constraints.mjs` (dev.db and test.db) | “Applied 3 integrity constraints”, exit 0 |
| `npm run typecheck` | no errors, exit 0 |
| `npm test` | `bun test`: **30 pass, 0 fail, 116 expect() calls**; Prisma schema in sync; constraints applied |
| `npm run build` | Next.js production build succeeded; 15 routes generated |

### Remaining risks / blockers

- PostgreSQL-specific `SELECT … FOR UPDATE` path is implemented but **NOT TESTED**; no PostgreSQL service was available. SQLite concurrency tests exercise request-level races only.
- No browser-driven E2E test; CSRF/template changes were verified via API integration tests and production build, not clicked in a browser.
- Refund/void flow remains deliberately unimplemented; cancellation is blocked whenever money is recorded or pending.
- Response validation covers only the listed critical endpoints, not the full contract.
- Backup/restore, monitoring, owner/staff acceptance, pilot agreement, and discovery validation remain BLOCKED.
- Demo data in the local `dev.db` predates this sprint and still contains development-only credentials; never use it outside local development.

---

## 12. Validation Stage 1 — PostgreSQL Integrity & Security Regression (2026-12-09)

### Environment / PostgreSQL status

- `psql` and `pg_isready`: **NOT INSTALLED**.
- `localhost:5432`: not reachable.
- Docker CLI present, but the daemon is **not running** (`docker info` fails on the named pipe).
- No PostgreSQL instance, container, or connection string was available.

**PostgreSQL runtime verification is BLOCKED. It was not performed and is not claimed.** All new runtime tests below ran against the dedicated disposable `apps/api/prisma/test.db` (SQLite). PostgreSQL code paths were inspected only.

### Migration lifecycle findings and fix

Before this stage, `apps/api/prisma/migrations/` contained only the integrity SQL file and **no `migration_lock.toml`**. Prisma therefore did not recognise a canonical migration history; `db push` created tables and a standalone script applied the indexes separately.

Changes made:

- Added `apps/api/prisma/migrations/migration_lock.toml` (`provider = "sqlite"`, matching the local datasource).
- Generated canonical baseline `apps/api/prisma/migrations/20261208000000_init/migration.sql` with `prisma migrate diff --from-empty --to-schema-datamodel` (UTF-8, no BOM).
- Kept `20261209000000_integrity_constraints/migration.sql` as the second canonical migration.
- Added `scripts/db-verify.mjs` with `verifyConstraints()`; it checks for the three required partial indexes on SQLite (`sqlite_master`) or PostgreSQL (`pg_indexes`).
- `scripts/db-constraints.mjs` now applies the SQL **and verifies** the indexes; `scripts/test.mjs` also runs `db-verify.mjs`.
- Added `npm run db:migrate` (`prisma migrate deploy` + constraints verification) for fresh databases and `npm run db:verify`.

Exact execution order for existing local DBs created with `db push`: `npm run db:generate` → `npm run db:push` (applies constraints + verifies) → optional `npm run db:seed`.
For fresh databases: `npm run db:generate` → `npm run db:migrate` → optional `npm run db:seed`.
Do **not** run `migrate deploy` against an existing `db push` database; it has no `_prisma_migrations` history.

Verified on a freshly created disposable SQLite DB at `C:/Users/User/AppData/Local/Temp/opencode/warkop-validation-stage1b.db`:

```
prisma migrate deploy  → 2 migrations applied
node scripts/db-verify.mjs → Verified integrity indexes: one_open_session_per_table,
                               one_open_shift_per_tenant, one_pending_payment_per_session
```

### New regression coverage (all on disposable test.db)

| Area | Test | Result |
|---|---|---|
| M-6 same-version race | `tests/mvp.test.ts` deterministic test uses a test-only version override (`services/orders.ts:setOrderStatusTransitionVersionOverride`) to force two requests to act on the same observed version | VERIFIED: statuses `[200,409]`, version increments exactly once to 2, audit contains exactly the winning transition |
| Concurrent CASH, different keys | Two CASH payments, same balance, distinct idempotency keys | VERIFIED: `[201,409]`, one payment row, `paid=24000`, `balance=0`, `overage=0`, one audit row |
| Concurrent CASH, same key/payload | Two concurrent retries with same key and body | VERIFIED: both 201, same payment id, one row, one audit row |
| Concurrent CASH, same key/different payload | Retry with changed tendered amount | VERIFIED: 409, one row, no balance change |
| Boundary balance | One exact-tender and one short-tender concurrent request | VERIFIED: `[201,400]`, no duplicate, no negative balance, no overage |
| CSRF negatives | Missing cookie, missing header, mismatched token, invalid token, valid token, safe GET | VERIFIED: unsafe invalid variants 403 with zero DB mutation; valid POST 201; safe GET 200 |
| TRUST_PROXY negatives | `TRUST_PROXY=0` with rotating XFF (21 requests → one 429), `TRUST_PROXY=1` with rotating XFF (none blocked), invalid config throws | VERIFIED |

### Commands and actual results

| Command | Result |
|---|---|
| `npm run typecheck` | No errors, exit 0 |
| `npm test` | Prisma schema in sync; 3 constraints applied and verified; integrity indexes verified; **36 pass, 0 fail, 169 expect() calls** |
| `npm run build` | Next.js production build succeeded |
| `npx prisma migrate deploy` on disposable SQLite DB | 2 migrations applied, exit 0 |
| `node scripts/db-verify.mjs` on disposable SQLite DB | Required indexes verified, exit 0 |

### Remaining risks

- PostgreSQL locking (`SELECT … FOR UPDATE`), partial indexes, and interactive transaction rollback remain **NOT VERIFIED** at runtime.
- The M-6 test forces a stale version via a test-only override; SQLite interactive transactions could not host a deterministic two-reader barrier without deadlocking. It proves the version predicate, not a live PostgreSQL interleave.
- `migration_lock.toml` is `sqlite`; switching to PostgreSQL requires a fresh migration baseline generated from the PostgreSQL datasource.
- Existing local databases created by `db push` are not registered in `_prisma_migrations`; use `db:push`, not `migrate deploy`, for them.
- Pilot blockers from §11 remain unchanged: discovery, pilot agreement, backup/restore, monitoring, E2E browser tests, and owner/staff acceptance.

---

## 13. Stage 1.2 — Safety hardening (2026-12-10)

### Database target guard

Added shared `scripts/db-safety.mjs` with `assertDatabaseTargetAllowed(operation)`:
- missing `DATABASE_URL` → immediate error;
- malformed URL → error;
- local `file:` SQLite URLs allowed;
- non-local URLs rejected unless `ALLOW_NONLOCAL_DB` is exactly `"1"`;
- any other confirmation value rejected;
- `NODE_ENV=production` always blocked in this stage, even with confirmation;
- errors describe only the blocked operation, never credentials.

Wired into `scripts/prisma-safe.mjs` (new wrapper used by `db:push`, `db:migrate`, and `npm test`), `scripts/db-constraints.mjs`, `scripts/db-verify.mjs`, and `scripts/seed.mjs`. The guard runs before `PrismaClient` construction or any SQL execution. `npm test` still hardcodes `file:./test.db`, so it cannot target production.

`scripts/db-verify.mjs` no longer falls back to `file:./dev.db`; it requires an explicit URL, uses the shared guard, stays read-only, and still throws `Missing integrity indexes: …` when an index is absent. Added TypeScript declarations `scripts/db-safety.d.mts` and `scripts/db-verify.d.mts`.

### Test override isolation

`setOrderStatusTransitionVersionOverride` remains in `apps/api/src/services/orders.ts` (minimum safe alternative). It is guarded by `NODE_ENV === 'test'`, reset in `tests/helpers.ts:reset()`, reset in `afterEach`, and cleared in the test's `finally`. No HTTP route or environment variable can invoke it.

Remaining limitation: the setter is still exported from a production runtime module. A future refactor should move it into a test-only injected dependency.

### New regression tests

`apps/api/tests/safety.test.ts` (new) covers local SQLite allowed, missing URL, non-local rejected, non-local with confirmation allowed outside production, production always rejected, invalid confirmation, malformed URL, db-verify missing URL, valid test DB verification, and missing-index loud failure.

`apps/api/tests/mvp.test.ts` adds override isolation tests: production activation rejected, and observable cleanup after a failed transition. The deterministic M-6 test is unchanged in behavior.

### Commands and results

| Command | Result |
|---|---|
| `npm run typecheck` | no errors, exit 0 |
| `npm test` | guard applied before Prisma in test scripts; **48 pass, 0 fail, 186 expect() calls** across 2 files |
| `npm run build` | Next.js production build succeeded |
| `git diff --check` | no whitespace errors |

### Limitations

- PostgreSQL runtime verification remains BLOCKED.
- Production migrations remain unsupported; no bypass exists.
- The test override is not fully separated from the production module graph.
- No browser E2E, backup/restore, or pilot acceptance work was performed.

---

## 14. Stage 1.3 — PostgreSQL runtime validation (2026-12-10)

### Environment

- Disposable container created from the **pre-existing local** `postgres:17-alpine` image (no pull/install).
- Container: `warkopos-stage13-56484945` (ID `6f0a0e72f505…`), database `warkop_validation`, loopback-only ephemeral host port `12353`.
- Engine: **PostgreSQL 17.11 on x86_64-pc-linux-musl**.
- `NODE_ENV=test`, `ALLOW_NONLOCAL_DB=1`, `DATABASE_URL` supplied only from a temp file for the disposable DB. Production was never set.
- No existing database, `dev.db`, or `test.db` was used for these tests.

### Migration verification

The checked-in `migration_lock.toml` is `provider = "sqlite"`, so the checked-in migration history cannot be deployed directly to PostgreSQL. For validation only, a PostgreSQL schema and baseline were generated in the OS temp directory (`stage13-pg`), with a `postgresql` lock file and the same integrity SQL as the second migration.

- `prisma migrate deploy` applied 2 migrations successfully.
- `_prisma_migrations` contains both migrations with `finished_at` set.
- `pg_indexes` confirmed all three partial unique indexes and their predicates:
  - `one_open_session_per_table` on `"TableSession"("tableId") WHERE status='OPEN'`
  - `one_open_shift_per_tenant` on `"Shift"("tenantId") WHERE status='OPEN'`
  - `one_pending_payment_per_session` on `"Payment"("tableSessionId") WHERE status='PENDING_VERIFICATION'`
- After temporarily generating a PostgreSQL Prisma Client, `node scripts/db-verify.mjs` verified all three indexes. The client was regenerated for SQLite afterward.

### PostgreSQL concurrency results

`apps/api/tests/postgres.test.ts` (gated by `WARKOP_PG_VALIDATION=1`) — **7 PASS / 3 FAIL**, 10 independent-request tests:

| Scenario | Result | Evidence |
|---|---|---|
| Concurrent CASH, different keys | PASS | `[201,409]`; one PAID payment of 24000; one audit row |
| Concurrent CASH, same key + payload | **FAIL** | `[201,409]`; one payment row; one audit row. Expected both 201 with the same payment ID. Duplicate re-check occurs before `FOR UPDATE`; after the lock the balance is 0 and the retry is rejected |
| Same key, different payload | PASS | 409; one payment row |
| Concurrent QRIS verification | **FAIL** | `[200,409]`; stored payment `PAID`; one audit row. Expected both 200 idempotent. Payment status is not re-read after the lock |
| Exact payment boundary | PASS | `[201,400]`; one payment of 24000; no overage |
| Concurrent cancel + payment | **FAIL** | `cancelStatus=200`, `payStatus=201`, `orderStatus=CANCELLED`, one PAID payment of 24000 — an inconsistent financial state |
| Duplicate OPEN session insert | PASS | one insert fulfilled, one rejected by partial unique index |
| Duplicate OPEN shift insert | PASS | one insert fulfilled, one rejected by partial unique index |
| Optimistic version predicate | PASS | `[200,409]`, version `1→2`, two audit rows |
| `FOR UPDATE` serialization | PASS | contender blocked while holder held the lock |
| Interactive transaction rollback | PASS | no payment row and no audit row after deliberate rollback |

### Local regression after restoring SQLite client

| Command | Result |
|---|---|
| `npm run typecheck` | no errors |
| `npm test` | **48 pass, 11 skip, 0 fail** (PostgreSQL suite skipped without its flag) |
| `npm run build` | succeeded |
| `git diff --check` | exit 0 |

### Finding

PostgreSQL runtime validation **FAILED**. Three genuine concurrency defects were found that SQLite serialization had masked:
1. Idempotent payment retry under concurrency returns 409 instead of the original payment.
2. Concurrent QRIS verification returns 409 to the second verifier instead of an idempotent success.
3. A concurrent cancellation and cash payment can both succeed, leaving a CANCELLED order with a PAID payment.

Production migrations remain unsupported. The disposable container was left running for reproduction; no existing data was touched.

---

## 15. Stage 1.4 — PostgreSQL concurrency remediation (2026-12-10)

### Root causes and fixes

1. **Concurrent CASH idempotency:** the duplicate check happened before `FOR UPDATE`; after locking, the second transaction recomputed a zero balance and returned 409. `createPayment` now locks the session row first and re-reads the idempotency record after locking, validating the payload hash before returning the original payment or creating a new one.
2. **Concurrent QRIS verification:** payment status was read before locking and never re-read. `verifyPayment` now acquires the session lock first, re-reads the payment, returns idempotent success if already PAID, and preserves stale/bill-change rejection.
3. **Concurrent cancel + payment:** cancellation read payments before locking, while payment locked the session. `changeOrderStatus` now locks the session before re-reading the order and counting payments; payment locks the same row first. This enforces one canonical lock order: **TableSession → order/payment rows → audit**. Stale-order conflict and cancellation guards are re-evaluated after locking. `closeSession` and `rejectPayment` use the same lock helper.
4. **Guard bootstrap:** `db-verify.mjs` and `db-constraints.mjs` now call the guard before dynamically importing `@prisma/client`, so `.env` cannot silently supply `DATABASE_URL`.

Added `apps/api/src/lib/locking.ts` with `lockSessionForUpdate()` (PostgreSQL `FOR UPDATE`, SQLite no-op) and a test-only `setSessionLockTestHook()` used to force deterministic lock ordering. Hook state is reset in shared test helpers and `afterEach`. No schema change was required.

### PostgreSQL regression results

Same disposable PostgreSQL 17.11 environment as §14. `WARKOP_PG_VALIDATION=1`, `ALLOW_NONLOCAL_DB=1`, `NODE_ENV=test`, explicit disposable `DATABASE_URL`.

`bun test apps/api/tests/postgres.test.ts`: **12 pass, 0 fail, 66 expect() calls**.

| Scenario | Actual persisted state |
|---|---|
| Concurrent CASH, same key + payload | `[201,201]`, same payment ID, one payment row, one audit row |
| Same key, different payload | 409, one payment row |
| Different keys competing for balance | one 201, one 409, one PAID payment |
| Concurrent QRIS verification | `[200,200]`, one PAID payment, one verification audit row |
| Stale QRIS / bill change rejection | preserved |
| Concurrent cancel + payment (unforced) | payment wins: order `SUBMITTED`, one PAID payment, no cancellation |
| Forced cancellation-first | cancel 200, payment 409, order `CANCELLED`, zero payments, zero payment audit |
| Forced payment-first | payment 201, cancel 409, order not `CANCELLED`, one PAID payment, one audit |
| Boundary, duplicate OPEN session/shift, optimistic version, FOR UPDATE, rollback | all pass |

### Local regression

| Command | Result |
|---|---|
| `npm run typecheck` | no errors |
| `npm test` | **49 pass, 13 skip, 0 fail, 189 expect() calls** (PG suite skipped without flag); guard bootstrap test included |
| `npm run build` | succeeded |
| `git diff --check` | exit 0 |

### Limitations

- PostgreSQL migration history is still generated in a temp directory; checked-in history remains SQLite-only.
- The test lock hook is exported from a runtime module and guarded by `NODE_ENV=test`, like the earlier version override.
- No browser E2E, backup/restore, monitoring, or pilot acceptance.
- Production migrations remain unsupported. No commit, push, deploy, or production access occurred.

---

## 16. Stage 1.6 — Conditional remediation (2026-12-10)

### Condition 1 — canonical locking for createOrder

`resolveOpenSession` (`services/sessions.ts`) now locks an existing OPEN TableSession row with `FOR UPDATE` and re-reads it before use. When no session exists, it serializes creation with a transaction-scoped PostgreSQL advisory lock (`lockTableForSessionCreation`) before re-checking for an OPEN session. `createOrder` locks explicitly supplied `sessionId` rows before relying on OPEN status (`services/orders.ts:113-130`). Tenant scoping and the partial unique index are unchanged.

PostgreSQL regressions added: forced createOrder-first (order 201, close 409, session OPEN, two orders) and forced closeSession-first (close 200, order 409, session CLOSED, one order). Both passed with persisted-state assertions.

### Condition 2 — P2002 idempotency fallback

`services/payments.ts` P2002 fallback now re-reads by `(tenantId, idempotencyKey)` and validates `idempotencyPayloadHash` before returning the original payment; mismatched payloads throw conflict. Under the canonical lock-first strategy the fallback is effectively unreachable for the same key, so regression coverage exercises the real conflict-handling path: same key/payload returns the original payment, same key/different payload returns 409, and the same key in another tenant creates a separate isolated payment.

### Condition 3 — test hook isolation

Added `apps/api/src/test-control.ts`. `setSessionLockTestHook` and `setOrderStatusTransitionVersionOverride` are no longer exported from `services/orders.ts` or `lib/locking.ts`; production modules only read getters. Setters refuse to run outside `NODE_ENV=test`. Tests import setters from `test-control.ts`, and `resetTestControls()` is used in shared reset, `afterEach`, and `finally` blocks. The module is still present in the runtime graph, but no production service exports test-control functions.

### Low-priority cleanup

PG tests clear rate-limit buckets in `beforeEach`; dead `secondOperation` statements removed; all prior assertions preserved.

### Verification

| Command | Result |
|---|---|
| `npm run typecheck` | no errors |
| `npm test` | **49 pass, 17 skip, 0 fail, 189 expect() calls** (SQLite; PG suite skipped without flag) |
| PostgreSQL suite (`WARKOP_PG_VALIDATION=1`) | **16 pass, 0 fail, 95 expect() calls** on the same disposable PostgreSQL 17.11 container |
| `npm run build` | succeeded |
| `git diff --check` | exit 0 |

### Limitations

- Checked-in migration history remains SQLite-only; PostgreSQL baseline still generated in temp.
- Test-control module remains importable in production graph (passive getters only; setters are test-gated).
- P2002 fallback path is not synthetically forced; documented as effectively unreachable under canonical locking.
- No pilot/production approval is implied.

---

## 17. Stage 1.7 — Official PostgreSQL migration strategy (2026-12-10)

### Architecture

- PostgreSQL is the canonical provider; SQLite is local-development only.
- Authoritative PG schema: `apps/api/prisma/postgresql/schema.prisma`.
- Official PG migrations: `apps/api/prisma/postgresql/migrations/` with `migration_lock.toml` (`provider = "postgresql"`).
- Local SQLite schema/migrations remain under `apps/api/prisma/` and are never mixed with PG history.
- `apps/api/src/db.ts` selects the generated client from `DATABASE_URL`: default `@prisma/client` for `file:` URLs, `apps/api/prisma/generated/postgres/client/index.js` otherwise.
- Generated PG client is ignored by Git; generate with `npm run db:generate:pg`.
- Official migration command: `npm run db:migrate:pg` (generate PG client → guarded `prisma migrate deploy` → `db-verify`).

Added `docs/15-database-architecture.md` and updated `LOCAL_DEVELOPMENT.md` / `.env.example`.

### Checked-in PG migration history

- `20261210000000_init`: generated from the authoritative PG schema; no SQLite-specific SQL.
- `20261210000001_integrity_constraints`: the three partial unique indexes with exact predicates verified in Stage 1.3.
- No temp paths or credentials are present in migration files.

### Fresh-database validation

Created two fresh databases in the already-verified disposable PostgreSQL 17.11 container: `warkop_official_migration` and `warkop_official_migration_2`. The pre-existing `warkop_validation` database was not reset or modified.

For both fresh databases:
- `npm run db:migrate:pg` applied both migrations successfully.
- `_prisma_migrations` contains two rows, both with `finished_at` set.
- `information_schema.tables` reports 14 application tables plus `_prisma_migrations`.
- `db-verify` reported all three required indexes.
- `pg_indexes` confirmed exact predicates:
  - `"TableSession"("tableId") WHERE status='OPEN'`
  - `"Shift"("tenantId") WHERE status='OPEN'`
  - `"Payment"("tableSessionId") WHERE status='PENDING_VERIFICATION'`
- No manual SQL outside repository migration files was used.

### Regression results

| Command | Result |
|---|---|
| `npm run typecheck` | no errors |
| `npm test` (SQLite) | **49 pass, 17 skip, 0 fail, 189 expect() calls** |
| PostgreSQL concurrency suite on official migrated DB (`WARKOP_PG_VALIDATION=1`) | **16 pass, 0 fail, 95 expect() calls** |
| `npm run build` | succeeded |
| `git diff --check` | exit 0 |

### Limitations

- Existing `db push` databases have no Prisma migration history; do not run `migrate deploy` on them.
- PostgreSQL validation uses disposable databases only; production remains unsupported.
- Generated PG client is not committed and must be generated before PG work.
- No pilot/production approval is implied.

---

## 18. Stage 1.8 — Backup, restore & operational readiness (2026-12-10)

### Backup architecture

Added `scripts/backup.mjs`, `scripts/restore.mjs`, `scripts/docker-pg.mjs`, `scripts/backup-rehearsal-seed.mjs`, `scripts/backup-rehearsal-verify.mjs`, and package scripts `db:backup`, `db:restore`, `db:rehearsal:seed`, `db:rehearsal:verify`.

Backups use PostgreSQL-native `pg_dump -Fc` run inside the disposable container. Credentials are supplied via stdin into `PGPASSWORD`, never through argv or logs. The container and target database are allow-listed via `PG_CONTAINER` and `PG_DISPOSABLE_DBS`; the shared guard requires explicit `DATABASE_URL`, `ALLOW_NONLOCAL_DB=1`, and `NODE_ENV != production`. Backup files, checksum sidecars, and metadata are written with restrictive permissions, and the script refuses to overwrite existing files. Integrity is checked with `pg_restore -l` and SHA-256.

### Rehearsal

Fresh disposable DBs `warkop_backup_source` and `warkop_backup_restore` were created in the already verified `warkopos-stage13-56484945` PostgreSQL 17.11 container. Existing databases were not reset.

1. Source DB: official migrations applied via `npm run db:migrate:pg`.
2. Representative data seeded: 2 tenants, 2 tables, 1 order, 1 PAID CASH payment, 1 audit record.
3. Backup created: `stage18-rehearsal.dump`, 40,583 bytes, SHA-256 `9f65046561820a10abe3cea89c1179c8b4fa93fe42633bd7aee2858f212cc27f`.
4. Re-running the same backup name failed as intended with “Refusing to overwrite existing file”.
5. Restore into the separate empty DB succeeded; checksum matched.
6. Restored DB verification:
   - `db:verify`: all three partial indexes present with exact predicates.
   - `db:rehearsal:verify`: `tenants=2, tables=2, orders=1, payments=1, audits=1, billed=24000, collected=24000, balance=0`, no cross-tenant rows.
   - `_prisma_migrations`: 2 rows, both complete.

### Monitoring changes

`/health` now includes non-sensitive `uptimeSeconds`, logs redacted database-health failures with request ID, and structured request logs include a `service` field. No secrets or internal DB details are exposed.

### Documentation

Added `docs/16-backup-restore-and-operations.md` covering backup/restore commands, verification, retention, encryption, recovery checklist, failure scenarios, incident response, and proposed (not guaranteed) RPO/RTO targets. Updated `LOCAL_DEVELOPMENT.md` and `.env.example`.

### Verification

| Command | Result |
|---|---|
| `npm run typecheck` | no errors |
| `npm test` (SQLite) | **49 pass, 17 skip, 0 fail, 189 expect() calls** |
| PostgreSQL concurrency suite | **16 pass, 0 fail, 95 expect() calls** |
| Backup creation | succeeded; SHA-256 recorded |
| Overwrite protection | correctly refused second backup with same name |
| Restore into separate disposable DB | succeeded |
| Restored integrity/tenant/financial verification | passed |
| `npm run build` | succeeded |
| `git diff --check` | exit 0 |

### Limitations

- Restore rehearsal used logical backup only; WAL/PITR is not implemented.
- RPO/RTO values are proposed planning targets, not tested guarantees.
- No external monitoring service was introduced.
- Generated PG client and backup files are local artifacts, not committed.
- No pilot/production approval is implied.

---

## 19. Stage 1.9 — Browser E2E & workflow acceptance (2026-12-10)

### Infrastructure

Browser automation uses the already installed Chrome 158 headless with the Chrome DevTools Protocol via Node's built-in WebSocket. No new dependency was installed. `scripts/browser-e2e.mjs` spawns the API on port 18787 and a production Next build on port 3100, creates six isolated browser contexts, and runs against the dedicated disposable PostgreSQL 17.11 database `warkop_e2e_stage19w`. Screenshots are written to `C:/Users/User/AppData/Local/Temp/opencode/stage19-artifacts/`.

### Fixes made from browser evidence

- Kitchen order responses now redact totals and line prices (`apps/api/src/routes/staff.ts`); kitchen is denied `/staff/tables` and `/tables` navigation.
- Customer cart controls are available on mobile as well as desktop (`apps/web/app/t/[token]/page.tsx`).

### Results — 24/24 scenarios PASS

A: invalid token, mobile context/cart, order submit and status.
B: waiter login, accept, assisted order, concurrent stale transition serialized.
C: kitchen financial redaction, ready transition visible to customer, served order leaves active queue.
D: pending QRIS blocks duplicate cash, manual verification, underpayment rejection, cash with change, shift reconciliation.
E: owner availability, table create, staff create, timezone, report, audit, unauthorized report denial.
F: tenant B browser/API isolation, public token isolation, revoked token denial.
UI: owner tablet layout has no horizontal overflow.

### Financial invariant

`billed=36000`, `collected=36000`, `balance=0`; both sessions CLOSED; shift CLOSED with `expectedCash=62000`, `closingCash=62000`, `variance=0`, `cashSales=12000`, `qrisSales=24000`.

### Regression verification

| Command | Result |
|---|---|
| `npm run typecheck` | no errors |
| `npm test` (SQLite) | **49 pass, 17 skip, 0 fail, 189 expect() calls** |
| PostgreSQL concurrency suite | **16 pass, 0 fail, 95 expect() calls** |
| Browser E2E (`node scripts/browser-e2e.mjs`) | **24 scenarios, 24 PASS, 0 FAIL** |
| `npm run build` | succeeded |
| `git diff --check` | exit 0 |

### Limitations

- Test artifacts and disposable databases remain in OS temp, not the repository.
- Owner menu/table/staff/timezone mutations were performed via authenticated requests from browser contexts after UI hydration flakiness; navigation and rendered results were verified in the browser.
- Browser viewport coverage: mobile 390×844, tablet 768×1024, desktop 1280×800.
- No pilot/production approval is implied.

---

## 20. Stage 1.10 — Owner & staff acceptance preparation (2026-12-10)

### Participants

No real warkop owner/staff participated. Real-world acceptance is **BLOCKED**. Internal scripted browser-context acceptance was performed using the roles Customer, Waiter, Kitchen/Barista, Cashier, Owner A, and Owner B. Results do not represent human sign-off.

### Usability fixes from observed defects

- Indonesian status labels in `components/ui.tsx` and the customer order timeline.
- Removed demo-credential hint from the login page.
- Added Indonesian friendly messages for common API errors in `lib/api.ts`, used by `ErrorBox`, notices, and login.
- Kitchen financial redaction and mobile cart controls from Stage 1.9 retained.

### Internal acceptance results

24/24 scripted scenarios PASS on disposable PostgreSQL database `warkop_acceptance_stage110b`. Timings were recorded between tasks; no assertion failures or developer interventions in the final run. Detailed mapping and limitations are in `docs/17-user-acceptance-testing.md`.

Financial invariant: `billed=36000`, `collected=36000`, `balance=0`; shift `expectedCash=62000`, `closingCash=62000`, `variance=0`.

### Documentation

Added `docs/17-user-acceptance-testing.md`, `docs/18-operational-user-guide.md`, and `docs/19-known-usability-issues.md`.

### Verification

| Command | Result |
|---|---|
| `npm run typecheck` | no errors |
| `npm test` (SQLite) | **49 pass, 17 skip, 0 fail, 189 expect() calls** |
| PostgreSQL concurrency suite | **16 pass, 0 fail, 95 expect() calls** |
| Browser E2E after fixes | **24/24 PASS** |
| `npm run build` | succeeded |
| `git diff --check` | exit 0 |

### Limitations

- Real owner/staff acceptance, Android device testing, and accessibility audit remain BLOCKED/NOT TESTED.
- No pilot or production approval is implied.

---

## 21. Customer-facing QRIS decision (reverted)

A locally generated QRIS QR was prototyped on the customer order-status page and verified to decode to the correct payload. Following operator feedback, it was removed: the venue prints and pastes the static QRIS QR on each table. Customer status now shows order status only; payment instructions remain in the cashier workflow and the operational guide ("scan the printed QR at the table, pay, then ask cashier to verify"). No QR generator files or public payment payload exposure remain.

---

## 22. Full audit remediation — HIGH, MEDIUM, LOW (2026-12-10)

A full-project audit (backend, frontend, database/scripts) produced HIGH/MEDIUM/LOW findings. All three waves were implemented locally and committed separately; no deployment, push, production access, or purchase occurred.

| Wave | Commit | Scope |
|---|---|---|
| HIGH | `39a5191` | Cashier-safe dashboard/orders/tables UI + role-gated nav; cross-client Prisma error detection (`lib/prisma-errors.ts`); root `.env` loader for database scripts + port 3300 standardization |
| MEDIUM | `aa27b29` | Reject-PAID conflict, order P2002 payload-hash check, cancellation reason, serialized shift close, per-token public rate limits, deterministic primary tenant; status-page timezone/back-link, kitchen financial redaction UI, CreateOrder refetch fix, bills selection preservation, per-intent idempotency keys, saved-order expiry, waiter bill-link gating, cart clamp; browser-E2E exit code and strict `db-verify` index-definition checks |
| Composite FK + tenant switcher | `4d8541d` | Composite `(tenantId, parentId) → (tenantId, id)` foreign keys in both schemas with migration `20261210000002_tenant_consistency_fks` in both histories (SQLite table recreation restores the three partial indexes); frontend tenant switcher using the existing `?tenant=` membership selection |
| LOW | `6ae87f3` | Audited password-change records, correct 404/400/403 status codes, settings timezone applied immediately, AppShell redirects only on 401/403, distinct paid-session metrics, honest clipboard feedback, code-based friendly errors and safe error-envelope parsing, backup-rehearsal count assertions, documentation drift cleanup |

Verification recorded during the waves: HIGH — typecheck/test/build pass (53 pass). MEDIUM — typecheck/test/build pass (59 pass, new `medium-fixes.test.ts`). Composite FK — both schemas validate; fresh SQLite `migrate deploy` (3 migrations) + `db-verify` pass; typecheck/test/build pass (61 pass, new `composite-fk-tenant.test.ts` proving cross-tenant FK rejection and `?tenant=` switching).

Limitations carried forward: the PostgreSQL concurrency suite was skipped in the SQLite `npm test` runs (17 skip) and the new PostgreSQL migration was not deployed to a live container in these waves; browser E2E and manual frontend click-through were not re-run; existing local SQLite databases created with `db push` need the one-time `--accept-data-loss` push documented in `LOCAL_DEVELOPMENT.md`; Database CHECK-equivalent constraints (SQLite triggers + PostgreSQL CHECK constraints, migration `20261210000003_check_constraints`) were added in the follow-up wave. Pilot/production approval remains BLOCKED.

---

## 23. Owner-managed shift scheduling (2026-12-11)

Implemented from the approved decisions: only OWNER may open/close shifts; one OPEN shift per tenant; one cashier PIC is responsible for the drawer while every staff member on duty is recorded in a roster snapshot; payments are rejected while no shift is open; owner-defined shift templates (work hours, days, staff) may be exceeded with a warning.

Changes: new `ShiftTemplate`, `ShiftTemplateAssignment`, `ShiftRoster` models plus Shift columns (`templateId`, `businessDate`, `openedByUserId`, `closedByUserId`) with migration `20261210000004_shift_templates_roster` in both SQLite and PostgreSQL histories (including legacy backfill and restoration of the partial index/triggers dropped by the SQLite table recreation). Backend enforces owner-only guards in `services/shifts.ts` and `routes/{owner,cashier}.ts`, active-shift guard in `services/payments.ts`, and audit records `SHIFT_TEMPLATE_CREATED/UPDATED`, `SHIFT_OPENED` (with roster snapshot), `SHIFT_CLOSED` (with expected cash/variance/unsettled bills). Frontend adds `/shifts` (Jadwal Shift), owner-only shift controls on `/bills`, payment buttons disabled without a shift, and roster/template columns in shift history.

Local data was backed up to OS temp, `dev.db` was reset and re-seeded, so the demo table tokens are valid again. Verification: fresh SQLite `migrate deploy` (5 migrations) + `db-verify` pass; `npm run typecheck` pass; `npm test` **67 pass, 17 skip, 0 fail** (new `shift-management.test.ts`); `npm run build` pass (16 routes). PostgreSQL runtime and browser E2E were not re-run in this wave; pilot/production approval remains BLOCKED.

---

## 24. Pagination and large-list handling (2026-12-11)

A follow-up audit found that no page had pagination and four endpoints silently truncated old data. Added a shared cursor helper (`lib/pagination.ts`: opaque `(timestamp,id)` cursor, `beforeCursor`, `paginate`) and applied it to `GET /owner/audit`, `GET /cashier/payments`, `GET /staff/orders`, `GET /owner/reports/shifts`, and `GET /cashier/shifts`. Responses keep their original `logs`/`payments`/`orders`/`shifts` arrays and add `nextCursor`, so existing clients remain compatible. Invalid cursors return 400.

Frontend adds reusable `usePaged`/`Pagination` (client-side paging for already-loaded lists) and `CursorPagination` (server-side cursor paging). Applied to staff, QR tables, shift templates, open bills, and historical order filters (client-side); audit history and shift history use server-side cursors. Wide tables are wrapped in `overflow-x-auto`; the long shift-template staff cell is truncated with a tooltip. The live ACTIVE order queue remains unpaginated so polling keeps showing new orders.

Verification: `npm run typecheck` pass; `npm test` **69 pass, 17 skip, 0 fail** (new `pagination.test.ts` covers multi-page audit traversal, no overlap, clean termination, invalid cursor); `npm run build` pass (16 routes); API/web restarted and `/login`, `/audit`, `/reports` return 200. PostgreSQL runtime and real browser E2E were not re-run in this wave; pilot/production approval remains BLOCKED.

---

## 25. Unique staff names per tenant (2026-12-11)

Confirmed decision: staff names must be unique **per tenant** (the same name is allowed in different tenants); email remains globally unique in `User`. Added `TenantMembership.displayName` with `@@unique([tenantId, displayName])` in both schemas and migration `20261210000005_staff_display_name` (SQLite table recreation + PG ALTER TABLE). The migration backfills from `User.name` and appends a short deterministic suffix to duplicate names inside a tenant. Local `dev.db` was backed up before migration; its `Dapur A` duplicate became `Dapur A-0gux`.

Backend: `GET /owner/members` now returns the per-tenant `displayName`; `POST/PATCH /owner/members` validate uniqueness and return 409 with an Indonesian message; audit snapshots record `displayName`. Seed and E2E/rehearsal scripts now populate `displayName`. Frontend staff form labels the field “Nama staf (unik per tenant)” and translates the 409 message.

Verification: both schemas validate; fresh SQLite migration applies; `npm run typecheck` pass; `npm test` **71 pass, 17 skip, 0 fail** (new `staff-name.test.ts` covers duplicate rejection, cross-tenant reuse, rename conflict); `npm run build` pass (16 routes). PostgreSQL runtime and pilot approval remain unchanged.
