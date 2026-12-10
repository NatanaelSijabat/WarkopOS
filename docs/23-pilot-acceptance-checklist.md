# Pilot Acceptance Checklist

Use this checklist before any real pilot. A missing item is **BLOCKED**, not PASS. No business has been contacted or approved.

## Authorization and scope

| Gate | Status | Evidence required |
|---|---|---|
| Authorized owner approval | BLOCKED | Written agreement from venue owner |
| Authorized staff participation | BLOCKED | Named owner-approved participants |
| Pilot start/end dates | BLOCKED | Approved scope document |
| Pilot tables (start with 5 proposed) | BLOCKED | Written scope |
| Data ownership/retention agreed | BLOCKED | Pilot agreement |
| Support hours and escalation agreed | BLOCKED | Signed/approved runbook |

## Technical readiness (internal evidence)

| Gate | Status | Evidence |
|---|---|---|
| Typecheck | PASS | `npm run typecheck` exit 0 |
| SQLite regression | PASS | 49 pass, 17 skip, 0 fail |
| PostgreSQL concurrency | PASS | 16 pass, 0 fail |
| PostgreSQL migration fresh DB | PASS | Two fresh disposable DBs; all migrations and indexes verified |
| Browser E2E | PASS | 24/24 scenarios |
| Internal role workflow | PASS | `docs/17-user-acceptance-testing.md` |
| Backup/restore rehearsal | PASS on disposable DB | `docs/16-backup-restore-and-operations.md` |
| Health endpoint | PASS | `apps/api/src/index.ts` `/health` |
| Tenant isolation | PASS | Browser + API tests |
| Financial reconciliation | PASS internally | billed=collected, balance=0, variance=0 |
| Security review | PARTIAL | Internal review only; no certification |

## Real-world gates

| Gate | Status | Notes |
|---|---|---|
| Real owner walkthrough | BLOCKED | No authorized participant |
| Real waiter walkthrough | BLOCKED | No authorized participant |
| Real kitchen/barista walkthrough | BLOCKED | No authorized participant |
| Real cashier walkthrough | BLOCKED | No authorized participant |
| Physical Android device test | BLOCKED | Emulated mobile only |
| QR camera scan test | BLOCKED | Not performed |
| Wi-Fi stability assessment | BLOCKED | Venue not assessed |
| Accessibility review | BLOCKED | Not performed |
| 24-hour / overnight shift rules confirmed | BLOCKED | Unvalidated assumption |
| Manual fallback agreed | BLOCKED | Proposed in runbook only |
| Financial reconciliation rehearsal with real staff | BLOCKED | Internal only |
| Backup/restore rehearsal in pilot environment | BLOCKED | Disposable local environment only |
| Known issues reviewed/accepted by owner | BLOCKED | `docs/19` not reviewed externally |
| HTTPS/domain/secret management | BLOCKED | Not configured |
| Process supervision/restart policy | BLOCKED | Not configured |
| Off-site backup destination | BLOCKED | Not configured |
| Log retention policy | BLOCKED | Not configured |

## Final gate

A real pilot may be considered only when every BLOCKED item above is resolved with recorded evidence and written authorization. Current status: **BLOCKED**.
