# WarkopOS — Local Development

This is a local, zero-budget build of the MVP described in `docs/04-prd-mvp.md`. It is **not** a validated pilot deployment. See `BUILD_STATUS.md` for test evidence and limitations.

## Prerequisites

- Node 20+ and npm
- Bun 1.3+ (runs the API and test suite)

## Setup

```powershell
npm install
npm run db:setup      # generate Prisma client, create local SQLite DB, seed demo data
npm run dev           # API on :8787, web on :3000
```

Open http://localhost:3000.

- Customer flow: `/t/demo-table-token-01`
- Staff logins: `owner@warkop.demo`, `cashier@warkop.demo`, `waiter@warkop.demo`, `kitchen@warkop.demo`
- Password for all demo users: `password123`
- Tenant B (isolation checks): `owner@kopi.demo` / `password123`, table token `beta-table-token-01`

## Checks

```powershell
npm run typecheck     # TypeScript strict, API + web
npm test              # creates test.db, applies integrity constraints, runs 30 integration tests
npm run build         # production Next.js build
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
