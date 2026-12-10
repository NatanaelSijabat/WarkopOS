-- Tenant-consistency composite foreign keys.
-- Child rows must reference parents in the same tenant: (tenantId, parentId) -> parent (tenantId, id).

-- DropForeignKey
ALTER TABLE "TableSession" DROP CONSTRAINT "TableSession_tableId_fkey";

-- DropForeignKey
ALTER TABLE "MenuItem" DROP CONSTRAINT "MenuItem_categoryId_fkey";

-- DropForeignKey
ALTER TABLE "Order" DROP CONSTRAINT "Order_tableSessionId_fkey";

-- DropForeignKey
ALTER TABLE "OrderItem" DROP CONSTRAINT "OrderItem_orderId_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_tableSessionId_fkey";

-- DropForeignKey
ALTER TABLE "WaiterCall" DROP CONSTRAINT "WaiterCall_tableId_fkey";

-- DropForeignKey
ALTER TABLE "WaiterCall" DROP CONSTRAINT "WaiterCall_tableSessionId_fkey";

-- CreateIndex
CREATE UNIQUE INDEX "DiningTable_tenantId_id_key" ON "DiningTable"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TableSession_tenantId_id_key" ON "TableSession"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MenuCategory_tenantId_id_key" ON "MenuCategory"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Order_tenantId_id_key" ON "Order"("tenantId", "id");

-- AddForeignKey
ALTER TABLE "TableSession" ADD CONSTRAINT "TableSession_tenantId_tableId_fkey" FOREIGN KEY ("tenantId", "tableId") REFERENCES "DiningTable"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_tenantId_categoryId_fkey" FOREIGN KEY ("tenantId", "categoryId") REFERENCES "MenuCategory"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_tenantId_tableSessionId_fkey" FOREIGN KEY ("tenantId", "tableSessionId") REFERENCES "TableSession"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_tenantId_orderId_fkey" FOREIGN KEY ("tenantId", "orderId") REFERENCES "Order"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_tenantId_tableSessionId_fkey" FOREIGN KEY ("tenantId", "tableSessionId") REFERENCES "TableSession"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaiterCall" ADD CONSTRAINT "WaiterCall_tenantId_tableId_fkey" FOREIGN KEY ("tenantId", "tableId") REFERENCES "DiningTable"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaiterCall" ADD CONSTRAINT "WaiterCall_tenantId_tableSessionId_fkey" FOREIGN KEY ("tenantId", "tableSessionId") REFERENCES "TableSession"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
