# WarkopOS — Agent Instructions

## Governing context
Read `docs/00-product-status.md`, `docs/01-core-prompt.md`, and the relevant product/technical document before making recommendations or changes.

## Working principles
- Plan first. Inspect the current repository and report findings before editing.
- Preserve existing user changes. Never overwrite or delete files without explicit approval.
- Do not install packages, update dependencies, run migrations, mutate Git state, deploy, or modify production services without explicit approval.
- Do not assume the pilot owner has agreed to participate. The owner has not yet been approached.
- Clearly label confirmed facts, assumptions, proposals, and decisions required.
- Do not fabricate test results, integrations, payment confirmation, performance, or deployment status.
- Prefer the smallest implementation that satisfies validated requirements.
- Do not build speculative features outside the approved MVP.
- Keep business rules in the backend. Never trust client-submitted totals, prices, tenant IDs, roles, or payment status.
- Enforce tenant isolation on every tenant-scoped operation.
- Preserve auditability for orders, payments, refunds/voids, shifts, and administrative changes.

## Required workflow for implementation tasks
1. Restate the objective and acceptance criteria.
2. Inspect relevant files and current architecture.
3. Produce a read-only plan: files to change, risks, dependencies, tests.
4. Wait for explicit approval before modifying files.
5. Implement only the approved scope.
6. Run only approved checks.
7. Report changed files, commands, test results, limitations, and remaining risks.

## Engineering principles
- TypeScript strictness; avoid `any`.
- Validate inputs at API boundaries.
- Use server-authoritative pricing and totals.
- Use database transactions for financial state changes.
- Make payment confirmation idempotent.
- Store timestamps consistently (UTC recommended) and render in the business timezone (initial default: Asia/Jakarta, subject to confirmation).
- Keep tenant data isolated and test cross-tenant access explicitly.
- Use explicit order/payment/shift state transitions.
- Avoid claiming offline support unless a tested offline design exists.

## Product principles
- QR ordering is an additional channel, not a forced replacement for waiter service.
- Static QRIS does not provide automatic payment confirmation by itself.
- Cash remains supported.
- The system must handle 24-hour operations and shift handovers.
- Reports must distinguish revenue, collected payments, outstanding balances, voids, and refunds.
