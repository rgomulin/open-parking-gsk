-- Свободный текст обращения и добровольные контакты отправителя «Мешает выехать».

-- AlterTable
ALTER TABLE "public"."VehicleBlockAlert"
    ADD COLUMN "message" TEXT,
    ADD COLUMN "replyRequested" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "senderName" TEXT,
    ADD COLUMN "senderPhone" TEXT;

-- CreateIndex
CREATE INDEX "VehicleBlockAlert_createdAt_idx" ON "public"."VehicleBlockAlert"("createdAt");
