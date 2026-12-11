-- Staff display names are unique per tenant.

ALTER TABLE "TenantMembership" ADD COLUMN "displayName" TEXT NOT NULL DEFAULT '';

-- Backfill from the existing user name, then give deterministic suffixes to
-- duplicates inside the same tenant so the unique index can be created safely.
UPDATE "TenantMembership" AS m
SET "displayName" = u."name"
FROM "User" AS u
WHERE u."id" = m."userId";

UPDATE "TenantMembership" AS m
SET "displayName" = m."displayName" || '-' || right(m."id", 4)
WHERE EXISTS (
  SELECT 1 FROM "TenantMembership" AS other
  WHERE other."tenantId" = m."tenantId"
    AND other."displayName" = m."displayName"
    AND other."id" < m."id"
);

CREATE UNIQUE INDEX "TenantMembership_tenantId_displayName_key" ON "TenantMembership"("tenantId", "displayName");
