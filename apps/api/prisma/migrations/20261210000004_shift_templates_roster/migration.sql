-- CreateTable
CREATE TABLE "ShiftTemplate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "daysMask" INTEGER NOT NULL DEFAULT 127,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ShiftTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ShiftTemplateAssignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "roleSnapshot" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShiftTemplateAssignment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ShiftTemplateAssignment_tenantId_templateId_fkey" FOREIGN KEY ("tenantId", "templateId") REFERENCES "ShiftTemplate" ("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ShiftRoster" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "roleSnapshot" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShiftRoster_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ShiftRoster_tenantId_shiftId_fkey" FOREIGN KEY ("tenantId", "shiftId") REFERENCES "Shift" ("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Shift" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "cashierUserId" TEXT NOT NULL,
    "templateId" TEXT,
    "businessDate" TEXT,
    "openedByUserId" TEXT NOT NULL DEFAULT '',
    "closedByUserId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "openedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "openingCash" INTEGER NOT NULL DEFAULT 0,
    "closedAt" DATETIME,
    "closingCash" INTEGER,
    "expectedCash" INTEGER,
    "variance" INTEGER,
    "notes" TEXT,
    "summary" TEXT,
    CONSTRAINT "Shift_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Shift_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ShiftTemplate" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Shift" ("cashierUserId", "closedAt", "closingCash", "expectedCash", "id", "notes", "openedAt", "openingCash", "status", "summary", "tenantId", "variance") SELECT "cashierUserId", "closedAt", "closingCash", "expectedCash", "id", "notes", "openedAt", "openingCash", "status", "summary", "tenantId", "variance" FROM "Shift";
DROP TABLE "Shift";
ALTER TABLE "new_Shift" RENAME TO "Shift";
CREATE INDEX "Shift_tenantId_status_idx" ON "Shift"("tenantId", "status");
CREATE INDEX "Shift_tenantId_openedAt_idx" ON "Shift"("tenantId", "openedAt");
CREATE UNIQUE INDEX "Shift_tenantId_id_key" ON "Shift"("tenantId", "id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "ShiftTemplate_tenantId_idx" ON "ShiftTemplate"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftTemplate_tenantId_id_key" ON "ShiftTemplate"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftTemplate_tenantId_name_key" ON "ShiftTemplate"("tenantId", "name");

-- CreateIndex
CREATE INDEX "ShiftTemplateAssignment_tenantId_idx" ON "ShiftTemplateAssignment"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftTemplateAssignment_templateId_userId_key" ON "ShiftTemplateAssignment"("templateId", "userId");

-- CreateIndex
CREATE INDEX "ShiftRoster_tenantId_idx" ON "ShiftRoster"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftRoster_shiftId_userId_key" ON "ShiftRoster"("shiftId", "userId");

-- Backfill legacy rows: the previous cashierUserId was both opener and PIC.
UPDATE "Shift"
SET "openedByUserId" = "cashierUserId",
    "closedByUserId" = CASE WHEN "status" = 'CLOSED' THEN "cashierUserId" ELSE NULL END,
    "businessDate" = strftime('%Y-%m-%d', "openedAt");

-- Restore the partial index and Shift CHECK-equivalent triggers dropped by the
-- table recreation above (the full trigger set is also re-applied by db-constraints.mjs).
CREATE UNIQUE INDEX IF NOT EXISTS "one_open_shift_per_tenant"
  ON "Shift" ("tenantId") WHERE "status" = 'OPEN';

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
