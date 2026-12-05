# QA & Test Plan

## Test layers
- Unit: calculations, state transitions, permission rules.
- Integration: database transactions, payment confirmation, shift close.
- API: validation, authorization, idempotency, error contracts.
- E2E: customer-to-staff-to-cashier workflows.
- Security: cross-tenant access, token guessing, privilege escalation.
- Operational: backup/restore, network interruption, shift handover.

## Critical scenarios
1. Valid table QR opens correct tenant/table menu.
2. Invalid/revoked QR token is rejected.
3. Customer cannot access another table's orders.
4. Unavailable menu item cannot be ordered.
5. Client-tampered price/total is ignored.
6. Duplicate order submission does not create unintended duplicate orders.
7. Additional order attaches to correct active session.
8. Waiter can create an assisted order.
9. Unauthorized role cannot verify payment.
10. QRIS order remains unpaid until cashier verification.
11. Repeated payment confirmation is idempotent.
12. Cash payment and change are calculated correctly.
13. Payment cannot silently exceed outstanding balance.
14. Cancelled order is excluded from paid sales according to defined rules.
15. Shift close flags unsettled bills.
16. Overnight shift reporting uses configured business-date rules.
17. Menu price change does not rewrite historical order item price.
18. Owner report reconciles with payment ledger.
19. Tenant A cannot read/update/delete Tenant B data.
20. Audit history records sensitive state changes.

## Release gates
- No unresolved critical/high security issue.
- Tenant isolation tests pass.
- Payment and report reconciliation tests pass.
- Backup restore procedure has been tested before real production data.
- Owner/staff acceptance tests pass.
- Manual fallback is documented.
- Known limitations are disclosed.
