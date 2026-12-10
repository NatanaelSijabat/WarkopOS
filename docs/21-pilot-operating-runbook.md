# Pilot Operating Runbook — Proposed, Not Approved

This runbook is a proposal for a future controlled pilot. It does not mean the venue has agreed to participate. Start with 5 tables as proposed in `docs/00-product-status.md`, then expand only after acceptance.

## Roles and responsibilities

| Role | Responsibility |
|---|---|
| Owner | Approves scope, menu/prices, staff accounts, shift rules, data handling; reviews daily reports and incidents |
| Waiter | Assists customers, creates assisted orders, moves orders through acceptance/service |
| Kitchen/Barista | Watches queue, starts preparation, marks orders ready |
| Cashier | Opens/closes shifts, verifies bills, records cash, manually verifies static QRIS, closes sessions |
| Administrator | Manages deployments, backups, health checks, account recovery; does not inspect business data routinely |
| Developer/support | Fixes defects, reviews logs with request IDs, supports rehearsals; no production data access without approval |

## Daily opening checklist

1. Confirm API and web health endpoints respond (`/health` returns `ok: true`, `database: up`).
2. Confirm network/Wi-Fi and at least one fallback device.
3. Cashier opens shift with counted opening cash.
4. Owner/waiter checks table statuses; only pilot tables are active.
5. Confirm menu prices and unavailable items match owner's approved list.
6. Confirm backup from previous day exists and checksum is recorded.

## Daily closing checklist

1. Cashier settles all pilot sessions or records outstanding bills explicitly.
2. Cashier closes shift with physical cash count; variance must be reviewed, not silently accepted.
3. Owner compares collected revenue, payment methods, voids, and outstanding balances.
4. Review audit history for payment verification, cancellations, staff changes, and settings changes.
5. Create daily backup; record checksum and storage location.
6. Log issues, near misses, and staff feedback.

## Support and escalation

- Level 1: on-site owner/supervisor checks device, network, and workflow steps in `docs/18-operational-user-guide.md`.
- Level 2: administrator checks `/health`, process status, logs by request ID, and backup status.
- Level 3: developer investigates reproducible defects with sanitized evidence; no customer data copied without approval.
- Any suspected duplicate/disputed payment stops cashier confirmation until owner reviews the bill and audit history.

## Pilot duration and success criteria (proposed)

Duration: 2 weeks for 5 tables, subject to written agreement.

| Metric | Proposed target |
|---|---|
| Orders recorded in system | ≥ 90% of pilot table orders |
| Payment reconciliation variance | 0 unexplained variance per shift |
| Duplicate payments | 0 |
| Unrecorded payments | 0 |
| Shift close duration | ≤ 10 minutes |
| Critical workflow failures | 0 |
| Staff feedback | Captured daily; no unresolved critical usability blocker |

These are proposed targets, not validated guarantees.

## Manual fallback

If the system is unavailable, staff temporarily return to paper order notes and manual cash/QRIS handling. Record which orders/payments were handled manually and reconcile when the system returns. No offline mode is claimed.
