-- Спринт 4: метаданные документов ГСК и журнал модерации доверенностей.
ALTER TABLE "public"."GskDocument"
  ADD COLUMN "fileName" TEXT,
  ADD COLUMN "mimeType" TEXT,
  ADD COLUMN "sizeBytes" INTEGER,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "public"."ProxyDocument"
  ADD COLUMN "rejectionReason" TEXT,
  ADD COLUMN "rejectedAt" TIMESTAMP(3),
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "ProxyDocument_agentId_isApproved_validUntil_idx"
  ON "public"."ProxyDocument"("agentId", "isApproved", "validUntil");
