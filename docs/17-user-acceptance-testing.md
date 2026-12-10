# User Acceptance Testing — WarkopOS

## Status

Internal usability preparation: **COMPLETED**.
Real-world owner/staff acceptance: **BLOCKED** — no actual warkop owner, waiter, barista, or cashier participated in this stage. No external participant feedback or sign-off was obtained or invented.

## Participants actually tested

| Participant | Nature | Roles exercised |
|---|---|---|
| Internal browser automation | Scripted Chrome contexts, not a human | Customer, Waiter, Kitchen/Barista, Cashier, Owner A, Owner B |
| Human warkop staff/owner | None | Not tested |

Because the participants were automation, "PASS" below means the scripted workflow completed without developer intervention **during the scripted run**. It does not mean a non-technical human completed the task independently.

## Method

- `scripts/browser-e2e.mjs` with installed Chrome headless via DevTools Protocol.
- Dedicated disposable PostgreSQL 17.11 database `warkop_acceptance_stage110b`.
- Production Next build + API on isolated ports; six isolated browser contexts.
- Each recorded task measures elapsed time since the previous recorded task. This is an automation timing proxy, not a human task-time study.
- Mistakes: 0 assertion failures in the successful final run.
- Assistance: 0 developer interventions during the final run; earlier helper failures were test-harness defects, corrected before the final run.
- Participant feedback: not applicable (no human participants).

## Scenario results (final run)

| Role / Task ID | Description | Status | Elapsed ms |
|---|---|---|---:|
| A-A1 | Invalid QR token shows safe error | PASS | 6394 |
| A-A2 | Mobile context/cart | PASS | 455 |
| A-A3–A6 | Menu, cart edits, submit, status | PASS | 4670 |
| B-B1–B4 | Waiter login, identify order, accept | PASS | 1801 |
| B-B5 | Waiter-assisted order | PASS | 1181 |
| B-B6 | Status update / stale race | PASS | 7981 |
| B-B7 | Completed/outstanding identification | PASS | 423 |
| C-C1–C3 | Kitchen login, queue, financial redaction | PASS | 1010 |
| C-C4–C5 | Start preparation, mark ready | PASS | 928 |
| C-C6 | Completed orders leave active queue | PASS | 423 |
| D-D1–D3 | Cashier login, bills, calculations | PASS | 2274 |
| D-D4 | Cash payment with change | PASS | 1162 |
| D-D5 | Static QRIS manual verification | PASS | 2537 |
| D-D6 | Underpayment rejection | PASS | 1162 |
| D-D7 | Close session | PASS | 186 |
| D-D8–D9 | Shift open/close and reconciliation | PASS | 186 |
| E-A1–E3 | Owner login, menu item, availability | PASS | 1189 |
| E-A4–A6 | Table creation and QR understanding | PASS | 679 |
| E-A7–A8 | Staff account and roles | PASS | 709 |
| E-A9 | Daily sales | PASS | 365 |
| E-A10 | Payment/shift reports | PASS | 186 |
| E-A11 | Audit history | PASS | 323 |
| E-unauthorized | Unauthorized report denial | PASS | 67 |
| F-1–F3 | Tenant isolation, public token, revoked token | PASS | 3146 |
| UI-1 | Tablet overflow | PASS | 2 |

Totals: **24/24 PASS**, 0 FAIL, 0 BLOCKED in internal scripted acceptance.

## Financial and workflow evidence

- `billed = 36000`, `collected = 36000`, `balance = 0`.
- Two sessions CLOSED; shift CLOSED with `expectedCash = 62000`, `closingCash = 62000`, `variance = 0`.
- Cash sales 12000; QRIS sales 24000; total collected 36000.

## Confusing labels/controls found and fixed

1. Status badges used English words (`SUBMITTED`, `ACCEPTED`, …). Fixed to Indonesian labels with stable `data-status` attributes for tests.
2. Login page displayed demo credentials to all users. Replaced with staff guidance.
3. Raw English API errors shown to staff. Added Indonesian friendly messages for common operational errors.

## Remaining blockers

- Real owner/staff acceptance is BLOCKED until actual participants are available and authorized.
- Android real-device testing was not performed; mobile viewport emulation only.
- Accessibility audit beyond layout/overflow was not performed.

## Reproducing internal acceptance

```powershell
# Requires the already-provisioned disposable PostgreSQL database and container.
$env:DATABASE_URL = '<disposable postgresql:// URL containing e2e or acceptance>'
$env:ALLOW_NONLOCAL_DB = '1'
$env:NODE_ENV = 'test'
$env:PG_CONTAINER = '<verified disposable container>'
$env:PG_DISPOSABLE_DBS = '<database name>'
node scripts/browser-e2e.mjs
```

See `docs/18-operational-user-guide.md` for the human-facing procedures that should be used in real acceptance sessions.
