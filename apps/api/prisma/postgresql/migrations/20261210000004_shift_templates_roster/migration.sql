-- AlterTable
ALTER TABLE "Shift" ADD COLUMN     "businessDate" TEXT,
ADD COLUMN     "closedByUserId" TEXT,
ADD COLUMN     "openedByUserId" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "templateId" TEXT;

-- Backfill legacy rows: the previous cashierUserId was both opener and PIC.
UPDATE "Shift"
SET "openedByUserId" = "cashierUserId",
    "closedByUserId" = CASE WHEN "status" = 'CLOSED' THEN "cashierUserId" ELSE NULL END,
    "businessDate" = to_char("openedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD');

-- CreateTable
CREATE TABLE "ShiftTemplate" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "daysMask" INTEGER NOT NULL DEFAULT 127,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShiftTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftTemplateAssignment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "roleSnapshot" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftTemplateAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftRoster" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "roleSnapshot" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftRoster_pkey" PRIMARY KEY ("id")
);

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

-- CreateIndex
CREATE UNIQUE INDEX "Shift_tenantId_id_key" ON "Shift"("tenantId", "id");

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ShiftTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftTemplate" ADD CONSTRAINT "ShiftTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftTemplateAssignment" ADD CONSTRAINT "ShiftTemplateAssignment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftTemplateAssignment" ADD CONSTRAINT "ShiftTemplateAssignment_tenantId_templateId_fkey" FOREIGN KEY ("tenantId", "templateId") REFERENCES "ShiftTemplate"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftRoster" ADD CONSTRAINT "ShiftRoster_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftRoster" ADD CONSTRAINT "ShiftRoster_tenantId_shiftId_fkey" FOREIGN KEY ("tenantId", "shiftId") REFERENCES "Shift"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
