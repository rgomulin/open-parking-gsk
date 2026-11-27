-- Спринт 7: журнал обходов/ППР и цепочка предупреждений о блокировке.

-- AlterTable
ALTER TABLE "public"."NotificationPreference"
    ADD COLUMN "notifyViolations" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "public"."MaintenanceTask"
    ADD COLUMN "category" TEXT NOT NULL DEFAULT 'OTHER',
    ADD COLUMN "description" TEXT,
    ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "public"."MaintenanceLog"
    ADD COLUMN "checkResults" JSONB,
    ADD COLUMN "photoKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "createdTicketId" TEXT;

-- CreateTable
CREATE TABLE "public"."MaintenanceCheckItem" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MaintenanceCheckItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Violation" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "spotId" TEXT,
    "plateNumber" TEXT,
    "description" TEXT NOT NULL,
    "photoUrls" TEXT[] NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    "reporterId" TEXT NOT NULL,
    "approverId" TEXT,
    "deadlineAt" TIMESTAMP(3),
    "decisionComment" TEXT,
    "resolutionComment" TEXT,
    "resolutionPhotoUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Violation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MaintenanceCheckItem_taskId_sortOrder_idx" ON "public"."MaintenanceCheckItem"("taskId", "sortOrder");

-- CreateIndex
CREATE INDEX "MaintenanceLog_taskId_completedAt_idx" ON "public"."MaintenanceLog"("taskId", "completedAt");

-- CreateIndex
CREATE INDEX "Violation_status_createdAt_idx" ON "public"."Violation"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Violation_spotId_plateNumber_idx" ON "public"."Violation"("spotId", "plateNumber");

-- AddForeignKey
ALTER TABLE "public"."MaintenanceLog" ADD CONSTRAINT "MaintenanceLog_createdTicketId_fkey" FOREIGN KEY ("createdTicketId") REFERENCES "public"."Ticket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."MaintenanceCheckItem" ADD CONSTRAINT "MaintenanceCheckItem_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "public"."MaintenanceTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Violation" ADD CONSTRAINT "Violation_spotId_fkey" FOREIGN KEY ("spotId") REFERENCES "public"."ParkingSpot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Violation" ADD CONSTRAINT "Violation_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Violation" ADD CONSTRAINT "Violation_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
