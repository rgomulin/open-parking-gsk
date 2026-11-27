-- История обращений: сохраняем точный текст отправленного уведомления.

-- AlterTable
ALTER TABLE "public"."VehicleBlockAlert"
    ADD COLUMN "notificationBody" TEXT;
