# Known Usability Issues

## Fixed in Stage 1.10

| Issue | Role affected | Operational impact | Fix | Evidence |
|---|---|---|---|---|
| Status badges used English words (`SUBMITTED`, `ACCEPTED`, `PREPARING`, `READY`, `SERVED`) | Customer, waiter, kitchen, cashier | Staff and customers could not quickly understand order progress | Indonesian labels with stable `data-status` attributes | Browser E2E status assertions; 24/24 PASS |
| Customer order timeline used English step labels | Customer | Order status page harder to understand | Indonesian step labels | Browser E2E customer status scenario |
| Login page showed demo credentials to all users | All staff | Confusing and inappropriate for real warkop staff | Replaced with “hubungi pemilik warkop” guidance | Browser E2E login scenarios |
| Common API errors appeared in raw English | All staff | Errors were not actionable for non-technical users | Indonesian friendly messages for login, payment, QRIS, underpayment, closed session, CSRF/session expiry | Browser E2E underpayment and QRIS duplicate scenarios |
| Kitchen could see order totals and line prices via staff order responses | Kitchen/barista | Violates least privilege and may distract preparation staff | Totals/line prices redacted for KITCHEN; table/financial navigation denied | `C-kitchen-financial-redaction` PASS |
| Mobile customer view had no cart quantity/removal controls | Customer | Customers could not edit cart on phones | Cart panel rendered on mobile with working controls | `A-mobile-context` PASS |

## Remaining known issues

| Severity | Issue | Status | Mitigation / next action |
|---|---|---|---|
| Medium | Real-world owner/staff acceptance not performed | BLOCKED | Schedule authorized session with actual warkop participants; do not contact businesses without approval |
| Medium | Android real-device testing not performed | NOT TESTED | Test on at least two common Android phones during pilot preparation |
| Medium | Accessibility beyond layout/overflow not audited | NOT TESTED | Add keyboard/screen-reader checks before pilot |
| Low | Some owner configuration actions were exercised through authenticated browser-context requests rather than DOM clicks due hydration timing | MITIGATED | Re-run manual click-through with real participants; UI rendered results were verified |
| Low | Browser E2E timings are elapsed intervals between scripted tasks, not human completion times | DOCUMENTED | Use real acceptance sessions for human timing data |
| Low | Next dev emitted cross-origin warning for 127.0.0.1 during earlier runs | NOT A USER DEFECT | Production build used for final E2E; no warning in final run |
| Low | Headless Chrome GPU/network-service errors appear on shutdown | NOT A PRODUCT DEFECT | Harmless test teardown noise on host |

## Non-issues confirmed

- No evidence of tenant leakage in browser or API checks.
- No negative balance, duplicate collection, or unrecorded payment movement in the acceptance scenario.
- Shift variance was zero with expected cash 62,000 and closing cash 62,000.
- No horizontal overflow on tablet viewport for owner pages.
