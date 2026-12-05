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
npm test              # creates test.db, runs 14 integration tests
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
| Time | UTC storage, Asia/Jakarta default business rendering, configurable cutoff | IMPLEMENTED (unvalidated default) |
| Realtime | 5–8 second polling with authoritative refetch | IMPLEMENTED |
| Offline | Not supported; UI shows retry/error states | IMPLEMENTED (no offline claim) |

## Deliberately deferred / unvalidated

- Split bills and partial payments (`allowSplitPayment` is stored but unused).
- Automated QRIS confirmation; screenshots are never authoritative.
- Inventory, payroll, loyalty, delivery, accounting, multi-branch analytics.
- Production hosting, backup/restore rehearsal, owner/staff acceptance, pilot agreement.
- `allowOrderBeforeAcceptance` is stored as a setting but not wired to a different workflow; acceptance is always available to staff.
