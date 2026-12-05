# Product Requirements Document — WarkopOS MVP

Status: Draft for discovery; not approved by a customer.

## 1. Problem
Initial observation indicates order recording is manual, waiters take orders, cashier handles payment, and static QRIS is used. Owner reporting needs remain unvalidated.

## 2. MVP objective
Validate whether a web-based ordering and operations workflow improves order visibility and transaction recording for a small pilot group of tables.

## 3. Users and permissions
| Role | Capabilities |
|---|---|
| Customer | Browse menu, submit order, view order reference/status, request waiter |
| Waiter | Create/assist orders, view assigned/active tables, submit orders |
| Kitchen/barista | View relevant order queue, update preparation status |
| Cashier | View bills, record cash/QRIS payment, verify and close bill |
| Owner/admin | Configure menu/tables/users, view reports, manage operational settings |
| SaaS platform admin | Tenant lifecycle and platform support; no routine access to tenant business data |

Role names and exact permissions must be validated with the venue.

## 4. MVP modules
### 4.1 Tenant and access
- Tenant profile and business timezone.
- User accounts and tenant memberships.
- Role-based access.
- Tenant-scoped data access.

### 4.2 Table and session
- Configure up to at least 50 tables for initial venue.
- Unique QR token per table; QR must not expose sequential internal IDs as authorization.
- Start/close table session or tab.
- Prevent accidental duplicate active sessions where business rules require one active tab per table.
- Show available/occupied/needs-attention state.

### 4.3 Menu
- Categories and menu items.
- Name, description, price, availability, optional image.
- Availability can be toggled by authorized staff.
- Price and item name snapshot at order time.

### 4.4 Ordering
- Customer scans QR and sees correct table.
- Browse menu and add items.
- Add item-level notes.
- Submit order.
- Waiter can create/assist an order.
- Additional orders can be attached to an active table session.
- Server calculates totals from current authoritative menu price or explicitly approved price snapshot rules.
- Duplicate submission protection.

### 4.5 Order processing
Proposed states:
- SUBMITTED
- ACCEPTED
- PREPARING
- READY
- SERVED
- CANCELLED

Transitions must be permission-controlled and audited. Validate whether ACCEPTED is necessary for the venue.

### 4.6 Billing and payment
- Consolidated bill per table session.
- Cash payment recording.
- Static QRIS payment recording with manual cashier verification.
- Payment status: UNPAID, PENDING_VERIFICATION, PAID, FAILED/REJECTED, REFUNDED (final vocabulary to be confirmed).
- Record verifier, timestamp, method, amount, and reference/note where appropriate.
- No automatic PAID state based solely on uploaded screenshot.
- Support partial payment/split bill only if validated for MVP; otherwise explicitly defer.
- Prevent duplicate payment confirmation.

### 4.7 Shift
- Open shift and close shift.
- Record cashier/user, opening cash if applicable, closing cash count, expected cash, variance, notes.
- Keep unsettled transactions visible at shift handover.
- Define overnight business date and shift cutoffs with owner.

### 4.8 Owner reports
- Gross sales from completed/paid transactions.
- Transaction count.
- Cash vs QRIS totals.
- Cancelled/voided/refunded totals shown separately.
- Best-selling items based on paid order items.
- Shift summary and reconciliation.
- Date filters using tenant timezone.
- Clearly label estimates and exclude unpaid orders from collected revenue.

## 5. Functional requirements and acceptance criteria

### FR-01 Table QR
Given a valid table QR, when a customer scans it, then the menu opens with the correct table context. Invalid, revoked, or unknown tokens must not expose table/session data.

### FR-02 Menu availability
Given an unavailable item, when customer views the menu, then it is clearly unavailable and cannot be submitted in a new order.

### FR-03 Order total
Given selected items and quantities, when order is submitted, then backend validates item availability and calculates the total. Client-submitted totals are ignored.

### FR-04 Additional order
Given an active table session, when another order is submitted for that session, then it is appended as a separate order while preserving prior order history.

### FR-05 Order state
Given an order, when an authorized staff member changes its state, then the transition is validated and an audit event is stored.

### FR-06 Static QRIS
Given an unpaid bill, when cashier selects QRIS, then system displays the amount and payment instructions. The bill remains unpaid until authorized cashier verifies payment.

### FR-07 Cash payment
Given an unpaid bill, when cashier records cash received and confirms the amount, then the payment record is stored and bill status is recalculated.

### FR-08 Duplicate confirmation
Given a payment already confirmed, when the same confirmation action is repeated, then no second payment is recorded.

### FR-09 Shift close
Given a shift with transactions, when cashier closes it, then system produces expected cash and payment summaries and flags unsettled transactions.

### FR-10 Tenant isolation
Given user A from tenant A, when they request tenant B data, then access is denied even if they guess or obtain an identifier.

### FR-11 Owner report
Given a date range, when owner opens reports, then figures are derived from authoritative transaction records and timezone boundaries are applied consistently.

## 6. Non-functional requirements
- Responsive on common mobile screens and desktop.
- Input validation on server.
- Role-based authorization.
- Tenant isolation tests.
- Audit trail for financial and privileged actions.
- Database backup and restore plan before real production use.
- Clear error states and retry behavior.
- No unsupported promise of offline operation.
- Performance targets to be defined after hosting and load assumptions are known.

## 7. Out of scope
Inventory, supplier, payroll, loyalty, multi-branch analytics, accounting/tax filing, delivery marketplace, automated QRIS gateway, AI forecasting.

## 8. Open questions
See `00-product-status.md` and discovery plan. This PRD must be revised after owner/staff interviews.
