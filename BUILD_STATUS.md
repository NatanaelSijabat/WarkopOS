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
