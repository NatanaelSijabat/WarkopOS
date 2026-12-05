# Security, Privacy & Operations

## Authentication
Choose a maintained authentication approach compatible with the stack. Use secure, httpOnly cookies for browser sessions where appropriate. Protect against CSRF according to the chosen session strategy. Enforce secure password handling or delegate to a trusted identity provider.

## Authorization
- Deny by default.
- Verify role and tenant membership server-side.
- Separate waiter, kitchen, cashier, owner, and platform administration privileges.
- Restrict payment verification and refunds to authorized roles.
- Log privileged actions.

## Tenant isolation
- Resolve tenant from authenticated context.
- Scope all database access.
- Test direct object reference and cross-tenant access attacks.
- Do not rely on hidden UI controls as authorization.

## Public QR security
- Use random, high-entropy, revocable tokens.
- Store token hashes where practical.
- Rate-limit public endpoints.
- Rotate/revoke compromised tokens.
- Limit customer access to the specific table/order context.
- Avoid exposing customer personal data.

## Payment security
- Never store QRIS credentials or merchant secrets in frontend.
- Static QRIS payment remains pending until cashier verifies it through the merchant's trusted channel.
- Do not trust screenshots as authoritative payment confirmation.
- Record verifier identity and timestamp.
- Prevent duplicate confirmations.
- Keep refunds/voids auditable.

## Privacy
- Collect the minimum personal data needed.
- Customer ordering should not require account registration unless a validated use case requires it.
- Define privacy notice, retention, access, export, and deletion policies before production.
- Restrict access to business reports and transaction details.

## Reliability
- Define a manual fallback for internet/device outage.
- Back up database before real operations.
- Test restoration, not only backup creation.
- Monitor application and database health.
- Document incident response and support contacts.
- Do not promise 24/7 uptime from a free-tier prototype.

## Operational launch checklist
- Owner approval and written pilot scope.
- Staff training.
- Menu and price verification.
- QR token test.
- Payment reconciliation rehearsal.
- Shift close rehearsal.
- Backup and restore test.
- Access review.
- Support and rollback plan.
