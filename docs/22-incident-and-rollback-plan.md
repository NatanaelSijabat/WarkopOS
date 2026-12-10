# Incident & Rollback Plan — Proposed

This plan covers a future controlled pilot only. No production deployment or real incident occurred during preparation.

## Common rule

Preserve money auditability first. If unsure whether a payment was recorded, stop confirming orders/payments and switch to paper recording. Reconcile later with owner supervision.

## API unavailable

- Symptoms: web app loads but actions fail; `/health` unreachable or 5xx.
- Action: check process supervisor and API logs with request ID. Restart API service.
- Fallback: manual order notes and manual cash/QRIS verification.
- Recovery: verify recent orders/payments against paper records before resuming.

## Database unavailable

- Symptoms: `/health` returns `database: down`; staff see repeated errors.
- Action: administrator checks PostgreSQL service, disk, connections, and logs.
- Do not run destructive commands. Do not restore over the existing database.
- Fallback: manual workflow.
- Recovery: restore only into a separate disposable database first, verify, then follow approved migration/restore plan.

## Internet interruption

- Customer QR ordering and staff browser actions stop working.
- No offline mode exists; show clear retry/error state.
- Fallback: waiter-assisted manual orders; cashier manual cash and QRIS verification via merchant app.
- After restoration, enter outstanding orders carefully and reconcile.

## Payment duplicated or disputed

1. Freeze further confirmation for that session.
2. Owner/cashier inspect bill, payment history, and audit records.
3. Do not delete records. No refund workflow is implemented.
4. Record the dispute in paper notes with table, time, amount, and staff involved.
5. Resolve manually according to venue policy; system records remain immutable evidence.

## Order disappears from kitchen queue

- Refresh the order page; polling refetches authoritative state.
- Check order status: SERVED and CANCELLED orders leave the active queue by design.
- If genuinely missing, revert to manual ticket and report with order number and request ID.

## Device loses session

- Session expires after 12 hours or cookies are cleared; staff must log in again.
- Refresh is safe: pages refetch authoritative server state.
- If a device is lost, administrator can revoke sessions via password change for that account (all sessions revoked).

## Backup restoration

- Use `npm run db:restore` only into a new empty disposable database listed in `PG_DISPOSABLE_DBS`.
- Verify checksum, `db:verify`, and `db:rehearsal:verify` before any consideration of switching systems.
- Never restore over an existing database. Never use production during preparation.

## When to return to manual

Return to paper immediately if:
- payments cannot be confirmed reliably;
- bills disagree with cash on hand;
- tenant/table context is wrong;
- API/database is unavailable for more than a short agreed threshold;
- staff cannot identify the active order state.

## Rollback of application changes

- Keep the previous known-good application version available for redeploy by the administrator.
- Database migrations are additive in this stage; do not edit applied migrations.
- If a migration fails, stop writes, preserve the database, and restore from a verified backup into a fresh environment only.
