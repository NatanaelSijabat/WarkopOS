-- CHECK-equivalent constraints for SQLite.
-- SQLite cannot add CHECK constraints to existing tables, so BEFORE INSERT/UPDATE
-- triggers enforce the same rules that PostgreSQL enforces with real CHECK
-- constraints (see the PostgreSQL check-constraints migration). Applied by
-- scripts/db-constraints.mjs for db-push databases and shipped in the SQLite
-- migration history for migrate-deploy databases.

CREATE TRIGGER IF NOT EXISTS "ck_tenant_cutoff_insert"
BEFORE INSERT ON "Tenant"
WHEN NEW."businessDayCutoffHour" NOT BETWEEN 0 AND 23
BEGIN SELECT RAISE(ABORT, 'ck_tenant_cutoff_hour'); END;

CREATE TRIGGER IF NOT EXISTS "ck_tenant_cutoff_update"
BEFORE UPDATE ON "Tenant"
WHEN NEW."businessDayCutoffHour" NOT BETWEEN 0 AND 23
BEGIN SELECT RAISE(ABORT, 'ck_tenant_cutoff_hour'); END;

CREATE TRIGGER IF NOT EXISTS "ck_user_status_insert"
BEFORE INSERT ON "User"
WHEN NEW."status" NOT IN ('ACTIVE', 'INACTIVE')
BEGIN SELECT RAISE(ABORT, 'ck_user_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_user_status_update"
BEFORE UPDATE ON "User"
WHEN NEW."status" NOT IN ('ACTIVE', 'INACTIVE')
BEGIN SELECT RAISE(ABORT, 'ck_user_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_membership_role_status_insert"
BEFORE INSERT ON "TenantMembership"
WHEN NEW."role" NOT IN ('OWNER', 'MANAGER', 'WAITER', 'KITCHEN', 'CASHIER')
  OR NEW."status" NOT IN ('ACTIVE', 'INACTIVE')
BEGIN SELECT RAISE(ABORT, 'ck_membership_role_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_membership_role_status_update"
BEFORE UPDATE ON "TenantMembership"
WHEN NEW."role" NOT IN ('OWNER', 'MANAGER', 'WAITER', 'KITCHEN', 'CASHIER')
  OR NEW."status" NOT IN ('ACTIVE', 'INACTIVE')
BEGIN SELECT RAISE(ABORT, 'ck_membership_role_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_diningtable_status_insert"
BEFORE INSERT ON "DiningTable"
WHEN NEW."status" NOT IN ('AVAILABLE', 'OCCUPIED', 'NEEDS_ATTENTION')
BEGIN SELECT RAISE(ABORT, 'ck_diningtable_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_diningtable_status_update"
BEFORE UPDATE ON "DiningTable"
WHEN NEW."status" NOT IN ('AVAILABLE', 'OCCUPIED', 'NEEDS_ATTENTION')
BEGIN SELECT RAISE(ABORT, 'ck_diningtable_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_tablesession_status_insert"
BEFORE INSERT ON "TableSession"
WHEN NEW."status" NOT IN ('OPEN', 'CLOSED')
BEGIN SELECT RAISE(ABORT, 'ck_tablesession_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_tablesession_status_update"
BEFORE UPDATE ON "TableSession"
WHEN NEW."status" NOT IN ('OPEN', 'CLOSED')
BEGIN SELECT RAISE(ABORT, 'ck_tablesession_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_menuitem_price_insert"
BEFORE INSERT ON "MenuItem"
WHEN NEW."price" < 0 OR NEW."price" > 100000000
BEGIN SELECT RAISE(ABORT, 'ck_menuitem_price'); END;

CREATE TRIGGER IF NOT EXISTS "ck_menuitem_price_update"
BEFORE UPDATE ON "MenuItem"
WHEN NEW."price" < 0 OR NEW."price" > 100000000
BEGIN SELECT RAISE(ABORT, 'ck_menuitem_price'); END;

CREATE TRIGGER IF NOT EXISTS "ck_order_money_status_insert"
BEFORE INSERT ON "Order"
WHEN NEW."subtotal" < 0 OR NEW."total" < 0 OR NEW."version" < 0
  OR NEW."status" NOT IN ('SUBMITTED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED')
BEGIN SELECT RAISE(ABORT, 'ck_order_money_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_order_money_status_update"
BEFORE UPDATE ON "Order"
WHEN NEW."subtotal" < 0 OR NEW."total" < 0 OR NEW."version" < 0
  OR NEW."status" NOT IN ('SUBMITTED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED')
BEGIN SELECT RAISE(ABORT, 'ck_order_money_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_orderitem_qty_money_insert"
BEFORE INSERT ON "OrderItem"
WHEN NEW."quantity" < 1 OR NEW."unitPriceSnapshot" < 0 OR NEW."lineTotal" < 0
BEGIN SELECT RAISE(ABORT, 'ck_orderitem_qty_money'); END;

CREATE TRIGGER IF NOT EXISTS "ck_orderitem_qty_money_update"
BEFORE UPDATE ON "OrderItem"
WHEN NEW."quantity" < 1 OR NEW."unitPriceSnapshot" < 0 OR NEW."lineTotal" < 0
BEGIN SELECT RAISE(ABORT, 'ck_orderitem_qty_money'); END;

CREATE TRIGGER IF NOT EXISTS "ck_payment_money_status_insert"
BEFORE INSERT ON "Payment"
WHEN NEW."amount" < 0 OR NEW."amountTendered" < 0 OR NEW."changeDue" < 0
  OR NEW."status" NOT IN ('PENDING_VERIFICATION', 'PAID', 'REJECTED', 'REFUNDED')
  OR NEW."method" NOT IN ('CASH', 'QRIS_STATIC')
BEGIN SELECT RAISE(ABORT, 'ck_payment_money_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_payment_money_status_update"
BEFORE UPDATE ON "Payment"
WHEN NEW."amount" < 0 OR NEW."amountTendered" < 0 OR NEW."changeDue" < 0
  OR NEW."status" NOT IN ('PENDING_VERIFICATION', 'PAID', 'REJECTED', 'REFUNDED')
  OR NEW."method" NOT IN ('CASH', 'QRIS_STATIC')
BEGIN SELECT RAISE(ABORT, 'ck_payment_money_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_shift_money_status_insert"
BEFORE INSERT ON "Shift"
WHEN NEW."openingCash" < 0 OR NEW."closingCash" < 0 OR NEW."expectedCash" < 0
  OR NEW."status" NOT IN ('OPEN', 'CLOSED')
BEGIN SELECT RAISE(ABORT, 'ck_shift_money_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_shift_money_status_update"
BEFORE UPDATE ON "Shift"
WHEN NEW."openingCash" < 0 OR NEW."closingCash" < 0 OR NEW."expectedCash" < 0
  OR NEW."status" NOT IN ('OPEN', 'CLOSED')
BEGIN SELECT RAISE(ABORT, 'ck_shift_money_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_waitercall_status_insert"
BEFORE INSERT ON "WaiterCall"
WHEN NEW."status" NOT IN ('OPEN', 'ACKNOWLEDGED')
BEGIN SELECT RAISE(ABORT, 'ck_waitercall_status'); END;

CREATE TRIGGER IF NOT EXISTS "ck_waitercall_status_update"
BEFORE UPDATE ON "WaiterCall"
WHEN NEW."status" NOT IN ('OPEN', 'ACKNOWLEDGED')
BEGIN SELECT RAISE(ABORT, 'ck_waitercall_status'); END;
