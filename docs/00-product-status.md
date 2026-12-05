# Product Status, Decisions & Assumptions

## Confirmed from founder's observation
- The target venue is a 24-hour warkop.
- Approximately 50 tables were observed/reported.
- Order-taking and recording are currently manual.
- Waiters receive and record customer orders.
- Cashiers handle payment.
- QRIS is already used and is static (one QR for transactions).
- The owner has not yet been approached.
- The founder does not currently have a development budget.
- The founder's long-term goal is to build a product, not only a one-off freelance project.

## Proposed product direction
- Working name: WarkopOS.
- Product category: web-based POS and operations SaaS for Indonesian warkops/F&B SMEs.
- Customer access: mobile web, no app installation required.
- Staff and owner access: responsive web dashboards.
- Initial pilot scope: 5 tables, only after owner permission and agreement.
- Initial payment: cash and static QRIS with cashier verification.
- Long-term architecture: multi-tenant.

## Assumptions requiring validation
1. Customers will be willing to scan a table QR and order themselves.
2. Staff can reliably monitor an order dashboard during busy periods.
3. The venue has sufficiently reliable Wi-Fi/mobile internet.
4. Owner values daily and shift-based reporting.
5. Existing QRIS merchant app/dashboard can be used by cashier to verify payments.
6. Owner will allow a no-cost pilot in exchange for feedback and operational access.
7. Five tables are sufficient to validate usability and workflow.
8. There is demand among other warkops at the proposed subscription price.

## Decisions required before implementation
- Exact business timezone and shift definitions.
- Whether tables are always assigned one open tab/session at a time.
- Whether customers can split bills.
- Whether orders can be submitted before staff acceptance.
- Who can cancel an order and under what conditions.
- Whether kitchen/barista staff need a separate screen.
- Whether stock availability is manually toggled or inventory-managed.
- Whether customer ordering is anonymous or uses optional contact details.
- How payment evidence is checked and who can mark paid.
- How owner wants to define sales date for overnight shifts.
- Data retention, privacy notice, and account ownership.
- Hosting provider and acceptable service limits for a pilot.

## Status vocabulary
- OBSERVED: directly reported by founder.
- ASSUMPTION: not yet confirmed by owner/staff.
- PROPOSED: recommended product or technical design.
- APPROVED: explicitly accepted by founder and/or authorized customer.
- IMPLEMENTED: code exists.
- TESTED: specified test was executed.
- VERIFIED: result was inspected and evidence recorded.

Do not promote an assumption to an approved requirement without evidence.
