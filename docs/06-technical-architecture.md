# Technical Architecture — Proposed

Status: proposal; confirm after discovery and repository audit.

## Recommended stack
- Frontend: Next.js + React + TypeScript.
- Backend: Hono + Bun + TypeScript.
- Database: PostgreSQL.
- ORM: Prisma.
- API contract: OpenAPI with runtime validation.
- Hosting: evaluate free-tier providers for prototype; choose production hosting only after reliability, backup, and cost review.

## Logical components
1. Customer web: menu, cart, order submission, status.
2. Staff web: order queue, table/session, preparation.
3. Cashier web: bill, payment verification, shift.
4. Owner web: configuration, users, reports.
5. Backend API: authentication, authorization, business rules.
6. PostgreSQL: tenant-scoped transactional data.
7. Background processing: only when required; do not introduce queue infrastructure prematurely.

## Multi-tenancy
Recommended initial approach: shared database/shared schema with `tenant_id` on every tenant-owned record, combined with centralized authorization and tenant-scoped repository/service functions. Evaluate PostgreSQL row-level security as defense-in-depth if operationally appropriate.

Rules:
- Resolve tenant from authenticated membership or validated public table token.
- Never trust a client-provided tenant ID as authorization.
- Ensure every read/write query is tenant-scoped.
- Add cross-tenant integration tests.
- Unique constraints should include tenant scope where appropriate.
- Platform admin access must be exceptional, logged, and least-privilege.

## Transaction boundaries
Use database transactions for:
- Order creation and order item snapshots.
- Payment confirmation and balance recalculation.
- Refund/void operations.
- Shift close and reconciliation snapshot.
- Table session close.

Use idempotency keys for externally retried order/payment actions where appropriate.

## Realtime
MVP can begin with polling or server-sent events if sufficient. Choose WebSocket/realtime infrastructure only after validating latency and hosting constraints. The system must handle missed updates by refetching authoritative state.

## Offline behavior
Do not claim offline ordering in MVP. If internet drops, show a clear unavailable/retry state and preserve unsent cart locally only if safely implemented. Staff should have an agreed manual fallback process.

## Environments
- Local development.
- Preview/staging.
- Production pilot.

Keep secrets out of source control. Use separate credentials per environment. Document migrations and rollback/backup procedures.

## Observability
At minimum:
- Structured application logs.
- Request/correlation IDs.
- Error monitoring plan.
- Health endpoint.
- Database backup verification.
- Audit log for financial and administrative events.

## Architecture decisions to record
Use ADRs for tenant strategy, authentication, public QR token design, order state machine, payment model, shift/business date, realtime approach, and hosting.
