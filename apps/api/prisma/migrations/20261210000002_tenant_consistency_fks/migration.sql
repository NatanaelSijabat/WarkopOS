-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_TableSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "openedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "openedByUserId" TEXT,
    "closedAt" DATETIME,
    "closedByUserId" TEXT,
    CONSTRAINT "TableSession_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "TableSession_tenantId_tableId_fkey" FOREIGN KEY ("tenantId", "tableId") REFERENCES "DiningTable" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_TableSession" ("closedAt", "closedByUserId", "id", "openedAt", "openedByUserId", "status", "tableId", "tenantId") SELECT "closedAt", "closedByUserId", "id", "openedAt", "openedByUserId", "status", "tableId", "tenantId" FROM "TableSession";
DROP TABLE "TableSession";
ALTER TABLE "new_TableSession" RENAME TO "TableSession";
CREATE INDEX "TableSession_tenantId_tableId_idx" ON "TableSession"("tenantId", "tableId");
CREATE INDEX "TableSession_tenantId_status_idx" ON "TableSession"("tenantId", "status");
CREATE UNIQUE INDEX "TableSession_tenantId_id_key" ON "TableSession"("tenantId", "id");
CREATE TABLE "new_MenuItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" INTEGER NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "imageUrl" TEXT,
    "station" TEXT NOT NULL DEFAULT 'DEFAULT',
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MenuItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "MenuItem_tenantId_categoryId_fkey" FOREIGN KEY ("tenantId", "categoryId") REFERENCES "MenuCategory" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_MenuItem" ("archivedAt", "categoryId", "createdAt", "description", "id", "imageUrl", "isAvailable", "name", "price", "station", "tenantId", "updatedAt") SELECT "archivedAt", "categoryId", "createdAt", "description", "id", "imageUrl", "isAvailable", "name", "price", "station", "tenantId", "updatedAt" FROM "MenuItem";
DROP TABLE "MenuItem";
ALTER TABLE "new_MenuItem" RENAME TO "MenuItem";
CREATE INDEX "MenuItem_tenantId_categoryId_idx" ON "MenuItem"("tenantId", "categoryId");
CREATE TABLE "new_Order" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "tableSessionId" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "notes" TEXT,
    "subtotal" INTEGER NOT NULL,
    "adjustmentTotal" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL,
    "createdByUserId" TEXT,
    "publicOrderTokenHash" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "idempotencyPayloadHash" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Order_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Order_tenantId_tableSessionId_fkey" FOREIGN KEY ("tenantId", "tableSessionId") REFERENCES "TableSession" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Order" ("adjustmentTotal", "createdAt", "createdByUserId", "id", "idempotencyKey", "idempotencyPayloadHash", "notes", "orderNumber", "publicOrderTokenHash", "source", "status", "subtotal", "tableSessionId", "tenantId", "total", "updatedAt", "version") SELECT "adjustmentTotal", "createdAt", "createdByUserId", "id", "idempotencyKey", "idempotencyPayloadHash", "notes", "orderNumber", "publicOrderTokenHash", "source", "status", "subtotal", "tableSessionId", "tenantId", "total", "updatedAt", "version" FROM "Order";
DROP TABLE "Order";
ALTER TABLE "new_Order" RENAME TO "Order";
CREATE UNIQUE INDEX "Order_publicOrderTokenHash_key" ON "Order"("publicOrderTokenHash");
CREATE INDEX "Order_tenantId_tableSessionId_idx" ON "Order"("tenantId", "tableSessionId");
CREATE INDEX "Order_tenantId_status_idx" ON "Order"("tenantId", "status");
CREATE UNIQUE INDEX "Order_tenantId_idempotencyKey_key" ON "Order"("tenantId", "idempotencyKey");
CREATE UNIQUE INDEX "Order_tenantId_orderNumber_key" ON "Order"("tenantId", "orderNumber");
CREATE UNIQUE INDEX "Order_tenantId_id_key" ON "Order"("tenantId", "id");
CREATE TABLE "new_OrderItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "menuItemId" TEXT,
    "itemNameSnapshot" TEXT NOT NULL,
    "unitPriceSnapshot" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "notes" TEXT,
    "lineTotal" INTEGER NOT NULL,
    "station" TEXT NOT NULL DEFAULT 'DEFAULT',
    CONSTRAINT "OrderItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OrderItem_tenantId_orderId_fkey" FOREIGN KEY ("tenantId", "orderId") REFERENCES "Order" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_OrderItem" ("id", "itemNameSnapshot", "lineTotal", "menuItemId", "notes", "orderId", "quantity", "station", "tenantId", "unitPriceSnapshot") SELECT "id", "itemNameSnapshot", "lineTotal", "menuItemId", "notes", "orderId", "quantity", "station", "tenantId", "unitPriceSnapshot" FROM "OrderItem";
DROP TABLE "OrderItem";
ALTER TABLE "new_OrderItem" RENAME TO "OrderItem";
CREATE INDEX "OrderItem_tenantId_orderId_idx" ON "OrderItem"("tenantId", "orderId");
CREATE TABLE "new_Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "tableSessionId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "amountTendered" INTEGER,
    "changeDue" INTEGER,
    "receivedByUserId" TEXT,
    "verifiedByUserId" TEXT,
    "verifiedAt" DATETIME,
    "externalReference" TEXT,
    "note" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "idempotencyPayloadHash" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_tenantId_tableSessionId_fkey" FOREIGN KEY ("tenantId", "tableSessionId") REFERENCES "TableSession" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Payment" ("amount", "amountTendered", "changeDue", "createdAt", "externalReference", "id", "idempotencyKey", "idempotencyPayloadHash", "method", "note", "receivedByUserId", "status", "tableSessionId", "tenantId", "verifiedAt", "verifiedByUserId") SELECT "amount", "amountTendered", "changeDue", "createdAt", "externalReference", "id", "idempotencyKey", "idempotencyPayloadHash", "method", "note", "receivedByUserId", "status", "tableSessionId", "tenantId", "verifiedAt", "verifiedByUserId" FROM "Payment";
DROP TABLE "Payment";
ALTER TABLE "new_Payment" RENAME TO "Payment";
CREATE INDEX "Payment_tenantId_tableSessionId_idx" ON "Payment"("tenantId", "tableSessionId");
CREATE INDEX "Payment_tenantId_status_idx" ON "Payment"("tenantId", "status");
CREATE UNIQUE INDEX "Payment_tenantId_idempotencyKey_key" ON "Payment"("tenantId", "idempotencyKey");
CREATE TABLE "new_WaiterCall" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "tableSessionId" TEXT,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WaiterCall_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "WaiterCall_tenantId_tableId_fkey" FOREIGN KEY ("tenantId", "tableId") REFERENCES "DiningTable" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "WaiterCall_tenantId_tableSessionId_fkey" FOREIGN KEY ("tenantId", "tableSessionId") REFERENCES "TableSession" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_WaiterCall" ("createdAt", "id", "note", "status", "tableId", "tableSessionId", "tenantId") SELECT "createdAt", "id", "note", "status", "tableId", "tableSessionId", "tenantId" FROM "WaiterCall";
DROP TABLE "WaiterCall";
ALTER TABLE "new_WaiterCall" RENAME TO "WaiterCall";
CREATE INDEX "WaiterCall_tenantId_status_idx" ON "WaiterCall"("tenantId", "status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "DiningTable_tenantId_id_key" ON "DiningTable"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MenuCategory_tenantId_id_key" ON "MenuCategory"("tenantId", "id");

-- Restore partial integrity indexes dropped by the table recreations above.
CREATE UNIQUE INDEX IF NOT EXISTS "one_open_session_per_table"
  ON "TableSession" ("tableId") WHERE "status" = 'OPEN';

CREATE UNIQUE INDEX IF NOT EXISTS "one_open_shift_per_tenant"
  ON "Shift" ("tenantId") WHERE "status" = 'OPEN';

CREATE UNIQUE INDEX IF NOT EXISTS "one_pending_payment_per_session"
  ON "Payment" ("tableSessionId") WHERE "status" = 'PENDING_VERIFICATION';
