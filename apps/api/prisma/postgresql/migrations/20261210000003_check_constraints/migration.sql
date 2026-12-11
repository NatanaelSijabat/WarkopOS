-- CHECK-equivalent constraints: non-negative money/quantities and status/role allow-lists.
-- PostgreSQL enforces these with real CHECK constraints. SQLite enforces the same
-- rules with BEFORE INSERT/UPDATE triggers (see the SQLite migration of the same name),
-- because SQLite cannot add CHECK constraints to existing tables.

ALTER TABLE "Tenant" ADD CONSTRAINT "ck_tenant_cutoff_hour"
  CHECK ("businessDayCutoffHour" BETWEEN 0 AND 23);

ALTER TABLE "User" ADD CONSTRAINT "ck_user_status"
  CHECK ("status" IN ('ACTIVE', 'INACTIVE'));

ALTER TABLE "TenantMembership" ADD CONSTRAINT "ck_membership_role_status"
  CHECK (
    "role" IN ('OWNER', 'MANAGER', 'WAITER', 'KITCHEN', 'CASHIER')
    AND "status" IN ('ACTIVE', 'INACTIVE')
  );

ALTER TABLE "DiningTable" ADD CONSTRAINT "ck_diningtable_status"
  CHECK ("status" IN ('AVAILABLE', 'OCCUPIED', 'NEEDS_ATTENTION'));

ALTER TABLE "TableSession" ADD CONSTRAINT "ck_tablesession_status"
  CHECK ("status" IN ('OPEN', 'CLOSED'));

ALTER TABLE "MenuItem" ADD CONSTRAINT "ck_menuitem_price"
  CHECK ("price" >= 0 AND "price" <= 100000000);

ALTER TABLE "Order" ADD CONSTRAINT "ck_order_money_status"
  CHECK (
    "subtotal" >= 0 AND "total" >= 0 AND "version" >= 0
    AND "status" IN ('SUBMITTED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED')
  );

ALTER TABLE "OrderItem" ADD CONSTRAINT "ck_orderitem_qty_money"
  CHECK ("quantity" >= 1 AND "unitPriceSnapshot" >= 0 AND "lineTotal" >= 0);

ALTER TABLE "Payment" ADD CONSTRAINT "ck_payment_money_status"
  CHECK (
    "amount" >= 0
    AND ("amountTendered" IS NULL OR "amountTendered" >= 0)
    AND ("changeDue" IS NULL OR "changeDue" >= 0)
    AND "status" IN ('PENDING_VERIFICATION', 'PAID', 'REJECTED', 'REFUNDED')
    AND "method" IN ('CASH', 'QRIS_STATIC')
  );

ALTER TABLE "Shift" ADD CONSTRAINT "ck_shift_money_status"
  CHECK (
    "openingCash" >= 0
    AND ("closingCash" IS NULL OR "closingCash" >= 0)
    AND ("expectedCash" IS NULL OR "expectedCash" >= 0)
    AND "status" IN ('OPEN', 'CLOSED')
  );

ALTER TABLE "WaiterCall" ADD CONSTRAINT "ck_waitercall_status"
  CHECK ("status" IN ('OPEN', 'ACKNOWLEDGED'));
