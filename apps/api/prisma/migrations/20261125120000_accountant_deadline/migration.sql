-- Новая роль бухгалтера и настраиваемый срок сдачи показаний.
ALTER TYPE "UserRole" ADD VALUE 'ACCOUNTANT';

ALTER TABLE "public"."SystemSettings"
    ADD COLUMN "meterSubmissionDeadlineDay" INTEGER NOT NULL DEFAULT 10;
