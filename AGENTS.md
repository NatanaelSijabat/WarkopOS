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

## Operational memory — confirmed during validation

- **Static QRIS is already printed and pasted on the tables.** Do **not** generate or render a QR code on the customer web page, and do **not** expose the QRIS payload on public order-status responses. The customer pays by scanning the printed table QRIS with their own QRIS app; the cashier still verifies manually. Only cashiers need the QRIS instructions/payload in the staff UI.
- A generated-QR prototype on the customer status page was implemented and then explicitly rejected by the operator; do not reintroduce it without a new, explicit request.
- Local manual testing on this machine uses web port **3300** and API port **8787**. Port 3000 is inside a Windows TCP excluded range (`2922–3021`) and Next.js cannot bind to it (`EACCES`). `next dev` on 3300 previously exhausted memory; prefer a fresh `npm run build` + `next start -p 3300` for manual sessions.
- The API is started without `--watch` during manual sessions; restart it after backend source changes or those changes will not be visible.
- Cashier `/bills` must render an empty state when there are no bills/shifts. It previously showed a permanent “Memuat kasir…” spinner because loading was inferred from empty data; use an explicit `loaded` flag, not data emptiness.
- All validation stages remain local/internal only. Real owner/staff acceptance, physical Android testing, pilot authorization, production deployment, and business sign-off are still **BLOCKED** unless explicitly confirmed.
