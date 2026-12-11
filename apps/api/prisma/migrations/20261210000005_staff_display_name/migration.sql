-- Staff display names are unique per tenant.

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_TenantMembership" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL DEFAULT '',
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TenantMembership_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "TenantMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_TenantMembership" ("createdAt", "id", "role", "status", "tenantId", "userId") SELECT "createdAt", "id", "role", "status", "tenantId", "userId" FROM "TenantMembership";
DROP TABLE "TenantMembership";
ALTER TABLE "new_TenantMembership" RENAME TO "TenantMembership";
CREATE INDEX "TenantMembership_tenantId_idx" ON "TenantMembership"("tenantId");
CREATE INDEX "TenantMembership_userId_idx" ON "TenantMembership"("userId");
CREATE UNIQUE INDEX "TenantMembership_tenantId_userId_key" ON "TenantMembership"("tenantId", "userId");

-- Backfill from the existing user name, then give deterministic suffixes to
-- duplicates inside the same tenant so the unique index can be created safely.
UPDATE "TenantMembership" AS m
SET "displayName" = (SELECT u."name" FROM "User" AS u WHERE u."id" = m."userId");

UPDATE "TenantMembership" AS m
SET "displayName" = m."displayName" || '-' || substr(m."id", -4)
WHERE EXISTS (
  SELECT 1 FROM "TenantMembership" AS other
  WHERE other."tenantId" = m."tenantId"
    AND other."displayName" = m."displayName"
    AND other."id" < m."id"
);

CREATE UNIQUE INDEX "TenantMembership_tenantId_displayName_key" ON "TenantMembership"("tenantId", "displayName");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
