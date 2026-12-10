# Controlled Pilot Readiness Assessment

**Decision: BLOCKED** for an actual pilot. Technical/internal readiness is strong, but mandatory business and physical-device gates are unverified. This document is an assessment only; no deployment, contact with a business, production access, or infrastructure change was performed.

## Evidence labels

- **Verified fact:** observed in current source or recorded test output in `BUILD_STATUS.md`.
- **Test evidence:** command and result recorded in `BUILD_STATUS.md` stages 1–1.10.
- **Assumption:** plausible but unvalidated with the venue.
- **Recommendation:** proposed next action, not an approved decision.
- **Unverified/BLOCKED:** required evidence absent.

## 1. Inspected files (current working tree)

- Runtime: `apps/api/src/index.ts`, `db.ts`, `config.ts`, `http.ts`, `schemas.ts`, `openapi.ts`, `audit.ts`.
- Services: `services/{orders,payments,billing,billing-core,sessions,shifts,reports}.ts`.
- Routes: `routes/{auth,public,staff,cashier,owner}.ts`.
- Libraries: `lib/{access,crypto,env,idempotency,locking,errors,time,response-validation,billing-core,test-control}.ts`.
- Schema/migrations: `apps/api/prisma/schema.prisma`, `apps/api/prisma/postgresql/schema.prisma`, `postgresql/migrations/*`, `prisma/migrations/*`.
- Scripts: `scripts/{db-safety,prisma-safe,db-constraints,db-verify,backup,restore,docker-pg,e2e-seed,browser-e2e}.mjs`, `package.json`.
- Web: `apps/web/next.config.ts`, `app/(app)/*`, `app/t/[token]/page.tsx`, `app/o/[token]/page.tsx`, `app/login/page.tsx`, `components/{AppShell,ui}.tsx`, `lib/api.ts`.
- Docs: `docs/00…19`, `BUILD_STATUS.md`, `LOCAL_DEVELOPMENT.md`, `.env.example`.
- Tests: `apps/api/tests/{mvp,safety,postgres}.test.ts`, `helpers.ts`.

Git HEAD remained `084ab77`; all stage changes are uncommitted. `git diff --check` exit 0.

## 2. Technical readiness summary

| Area | Status | Evidence |
|---|---|---|
| PostgreSQL official migration history | VERIFIED internally | Two migrations applied to two fresh disposable PostgreSQL 17.11 DBs; `_prisma_migrations` complete; indexes verified — `BUILD_STATUS.md §17` |
| SQLite local workflow | VERIFIED | `npm test` 49 pass / 17 skip; `db:push` with guard and constraint verification |
| Financial concurrency | VERIFIED | PostgreSQL suite 16 pass; `services/payments.ts` locks session before re-reading idempotency/payment state |
| Tenant isolation | VERIFIED | API integration + browser E2E tenant B contexts; every tenant-owned query scoped by `tenantId` |
| Auth/CSRF/session | VERIFIED internally | `routes/auth.ts` backoff, uniform errors, demo-email block in production; `http.ts` double-submit CSRF + Origin check |
| Backup/restore | VERIFIED internally on disposable DB | `BUILD_STATUS.md §18`; restore into separate empty DB; checksum and index verification |
| Health/logging | VERIFIED | `index.ts` `/health`, redacted path logs, request IDs, error logging |
| Browser workflows | VERIFIED internally | 24/24 E2E PASS — `BUILD_STATUS.md §19` |
| Internal role acceptance | VERIFIED internally | 24 scripted role tasks PASS — `docs/17` |
| Real owner/staff acceptance | BLOCKED | No authorized human participants |
| Physical Android/device testing | BLOCKED | No physical devices used |
| Accessibility audit | NOT TESTED | Only layout/overflow checked |
| Production deployment | BLOCKED | No deployment configuration, HTTPS, process supervision, or secret manager implemented |

## 3. Infrastructure estimate for one controlled pilot

This is a planning estimate, not a deployed configuration.

| Component | Minimum recommended |
|---|---|
| Compute | 1 small VM, 2 vCPU; run Next production server, Bun API, reverse proxy |
| Memory | 4 GB RAM; PostgreSQL shared buffers conservative, Node/Bun single instance each |
| Storage | 20–40 GB SSD for DB, logs, and local backups |
| Database | PostgreSQL 15+; start `connection_limit=20`; PITR/WAL archiving recommended later |
| Network | Stable venue Wi-Fi for staff devices; customer QR may use mobile data |
| HTTPS | Reverse proxy (Caddy/nginx) with TLS certificate; set `WEB_ORIGIN` to HTTPS domain and `TRUST_PROXY` according to proxy behavior |
| Secrets | OS environment or secret manager; `SESSION_SECRET` ≥ 32 chars; never commit |
| Supervision | systemd or equivalent for API/web processes; automatic restart and log rotation |
| Backup | Daily logical backup, 7 daily + 4 weekly retention, stored off-host; monthly restore drill |
| Monitoring | `/health` polling from host/proxy; retain structured logs 30 days |
| Pilot scale | ~50 tables; start with 5 tables as proposed in `docs/00-product-status.md` |

**Critical infrastructure gaps:** no production deploy scripts, no HTTPS/domain configuration, no process supervisor configuration, no production secret store, no off-host backup destination, no log rotation rule. These are unresolved deployment tasks, not product defects.

## 4. Operational readiness (~50 tables)

Verified workflow: Customer → Waiter → Kitchen → Cashier → Owner, with table sessions, multiple orders per session, cash/QRIS, shifts, reports, and audit history.

Risks at 50-table scale:
- Polling every 5–8 s (`o/[token]`, `orders`, `tables`) creates avoidable load if every table and staff device is open; acceptable for 5 tables, requires measurement at 50.
- Static QRIS verification is manual; peak periods can create a cashier bottleneck.
- One OPEN session per table is DB-enforced; table handover requires closing and reopening.
- No offline mode. Internet loss blocks ordering/payment; manual fallback required.
- Cancellation after payment is blocked by design; disputed payments need a manual procedure, not an in-app refund.
- 24-hour operation and overnight shift/business-date rules remain unvalidated with the owner.

## 5. Physical-device readiness — BLOCKED

Checklist for later execution: Android waiter phones; kitchen display; cashier device; owner device; customer QR scanning with real camera; screen sizes; browser compatibility; Wi-Fi stability; interruption/recovery; 12-hour session expiry; refresh recovery; multiple devices accessing one table/session. No physical device test was performed.

## 6. Financial integrity

- Server-authoritative totals and snapshots: `services/orders.ts`.
- Balance helper: `lib/billing-core.ts`; no negative balances in tested flows.
- Lock-first transactions: `services/payments.ts`, `services/orders.ts`, `services/sessions.ts`, `lib/locking.ts`.
- Partial unique indexes: PostgreSQL integrity migration.
- Idempotency payload hash and P2002 validation: `services/orders.ts`, `services/payments.ts`, `lib/idempotency.ts`.
- Reports distinguish collected, voided, refunded, outstanding: `services/reports.ts`.
- Static QRIS remains manually verified; no gateway integration.
- No refund/void API exists; this is a documented product limitation, not a silent behavior.

## 7. Security assessment

No Critical or High **application-code** defect was confirmed in this review. Deployment-level High gaps exist (HTTPS/secret management/process supervision). Medium: test-control module is importable in production graph (setters test-gated). Low: audit rows are database records without tamper-evident hashing; appropriate for a controlled pilot, not certification. No security certification is claimed.

## 8. Mandatory real-world acceptance gates

| Gate | Status |
|---|---|
| Authorized owner approval | BLOCKED |
| Authorized staff participation | BLOCKED |
| Physical Android testing | BLOCKED |
| Realistic 5-table operational walkthrough | BLOCKED |
| Financial reconciliation rehearsal with real staff | BLOCKED |
| Backup/restore rehearsal in pilot environment | BLOCKED |
| Known issues reviewed and accepted by owner | BLOCKED |
| Pilot scope/duration approved | BLOCKED |
| Emergency manual fallback agreed | BLOCKED |

## 9. Final assessment

Technical implementation is ready for a **controlled internal validation stage only**. Mandatory business and physical-device gates are missing, so the readiness decision is **BLOCKED**. Passing internal tests does not constitute owner approval or pilot authorization.
