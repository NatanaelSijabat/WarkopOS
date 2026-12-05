# User Flows

## Customer QR ordering
1. Customer scans table QR.
2. System validates opaque QR token and resolves tenant/table.
3. Customer sees menu and table label.
4. Customer selects items, quantities, and notes.
5. Customer reviews cart.
6. Customer submits order.
7. Backend validates availability and calculates totals.
8. System creates order and returns order reference.
9. Staff dashboard receives order.
10. Customer may view status using a scoped, non-guessable reference/token.

Alternative: customer asks waiter; waiter creates the order in staff interface.

## Additional order
1. Table has an active session.
2. Customer or waiter creates another order.
3. System attaches order to active session.
4. Existing order records remain immutable except through audited correction flows.
5. Session bill aggregates eligible order items.

## Kitchen/barista
1. Staff signs in.
2. Sees queue filtered by preparation station/category if configured.
3. Opens order details.
4. Accepts/prepares items.
5. Marks items/order ready.
6. Waiter or staff marks served, if that status is tracked.

## Cashier and payment
1. Cashier opens table session/bill.
2. Reviews items, discounts/adjustments if permitted, and total.
3. Selects cash or QRIS.
4. Cash: records received amount and change.
5. QRIS: displays static QR instructions; cashier verifies via merchant channel.
6. Authorized cashier confirms payment.
7. System records payment and updates balance.
8. Session closes only when business rules permit.

## Shift handover
1. Outgoing cashier reviews shift summary.
2. System lists cash, QRIS, voids/refunds, and unsettled bills.
3. Cashier records physical cash count.
4. System calculates variance.
5. Cashier submits close.
6. Incoming cashier opens next shift.
7. Unsettled transactions remain visible and attributable; they are not silently discarded.

## Owner reporting
1. Owner selects business date/date range or shift.
2. System applies tenant timezone and business-day rules.
3. Dashboard shows paid sales, payment methods, transaction count, void/refund totals, top items, and shift reconciliation.
4. Owner can drill into authorized transaction details.
