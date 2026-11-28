-- Спринт 8: единый enum типов уведомлений, дедупликация Cron и новый флаг PROXY.
-- Миграция безопасна для повторного применения на уже мигрированной БД.

DO $$
BEGIN
    IF to_regtype('"public"."NotificationType"') IS NULL THEN
        CREATE TYPE "public"."NotificationType" AS ENUM (
            'METER_REMINDER',
            'INVOICE',
            'POLL',
            'TICKET',
            'VEHICLE_BLOCK',
            'VIOLATION',
            'PROXY'
        );
    END IF;
END
$$;

-- AlterTable
ALTER TABLE "public"."NotificationPreference"
    ADD COLUMN IF NOT EXISTS "notifyProxy" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: все существующие строковые значения входят в новый enum.
ALTER TABLE "public"."Notification"
    ALTER COLUMN "type" TYPE "public"."NotificationType"
    USING "type"::text::"public"."NotificationType";

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notification_userId_createdAt_isRead_idx"
    ON "public"."Notification"("userId", "createdAt", "isRead");

-- CreateTable (без FK к User: записи дедупликации живут независимо).
CREATE TABLE IF NOT EXISTS "public"."ReminderLog" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "public"."NotificationType" NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ReminderLog_key_key" ON "public"."ReminderLog"("key");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReminderLog_userId_idx" ON "public"."ReminderLog"("userId");
