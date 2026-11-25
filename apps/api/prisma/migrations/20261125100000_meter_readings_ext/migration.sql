-- Спринт 2: расширение показаний счётчиков и настройка обязательного фото.
ALTER TABLE "public"."SystemSettings" ADD COLUMN "requireMeterPhoto" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "public"."MeterReading"
    ADD COLUMN "isManual" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "submittedById" TEXT,
    ADD COLUMN "note" TEXT;

CREATE INDEX "MeterReading_submittedById_idx" ON "public"."MeterReading"("submittedById");

ALTER TABLE "public"."MeterReading" ADD CONSTRAINT "MeterReading_submittedById_fkey"
    FOREIGN KEY ("submittedById") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
