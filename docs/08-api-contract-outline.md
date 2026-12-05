# API Contract Outline

API naming and exact schemas are proposals. Validate against the selected auth and framework approach.

## Authentication and tenant
- `POST /auth/login`
- `POST /auth/logout`
- `GET /auth/me`
- `GET /tenants/current`
- `GET /tenants/current/members`

## Public customer endpoints
- `GET /public/tables/{publicToken}/menu`
- `POST /public/tables/{publicToken}/orders`
- `GET /public/orders/{publicOrderToken}`
- `POST /public/tables/{publicToken}/call-waiter`

Public endpoints must use high-entropy opaque tokens, rate limits, input validation, and narrow response payloads. Do not expose internal IDs or other customer orders.

## Staff endpoints
- `GET /staff/tables`
- `GET /staff/orders`
- `GET /staff/orders/{orderId}`
- `POST /staff/orders`
- `PATCH /staff/orders/{orderId}/status`
- `POST /staff/orders/{orderId}/cancel`

## Cashier endpoints
- `GET /cashier/bills/{sessionId}`
- `POST /cashier/payments`
- `POST /cashier/payments/{paymentId}/verify`
- `POST /cashier/payments/{paymentId}/reject`
- `POST /cashier/refunds` (only if refund workflow approved)
- `POST /cashier/shifts/open`
- `POST /cashier/shifts/{shiftId}/close`

## Owner endpoints
- CRUD menu categories/items.
- CRUD tables.
- Manage staff memberships/roles.
- `GET /owner/reports/sales`
- `GET /owner/reports/shifts`
- `GET /owner/reports/menu-performance`
- `GET /owner/reports/reconciliation`

## API rules
- Validate request and response schemas.
- Authenticate staff/owner endpoints.
- Authorize by tenant membership and role on every request.
- Derive tenant context server-side.
- Return consistent error codes and request IDs.
- Use idempotency for order submission/payment confirmation.
- Use optimistic concurrency/version checks for sensitive state transitions where appropriate.
- Never accept `status=PAID` from an untrusted customer request.
