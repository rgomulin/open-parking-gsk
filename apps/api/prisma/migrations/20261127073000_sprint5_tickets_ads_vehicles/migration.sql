-- Спринт 5: заявки, объявления и защита от спама в «Мешает выехать».

-- CreateTable
CREATE TABLE "public"."VehicleBlockAlert" (
    "id" TEXT NOT NULL,
    "plateNumber" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VehicleBlockAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VehicleBlockAlert_plateNumber_fromUserId_createdAt_idx" ON "public"."VehicleBlockAlert"("plateNumber", "fromUserId", "createdAt");

-- CreateIndex
CREATE INDEX "Ticket_userId_createdAt_idx" ON "public"."Ticket"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Ticket_status_category_idx" ON "public"."Ticket"("status", "category");

-- CreateIndex
CREATE INDEX "ClassifiedAd_category_isActive_idx" ON "public"."ClassifiedAd"("category", "isActive");
