-- AlterTable
ALTER TABLE "public"."Invoice" ADD COLUMN     "paymentSource" TEXT,
ADD COLUMN     "statusChangedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "public"."BankPayment" (
    "id" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "documentNumber" TEXT NOT NULL,
    "amountKopecks" INTEGER NOT NULL,
    "payerName" TEXT NOT NULL,
    "recipientName" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "invoiceId" TEXT,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BankPayment_externalId_key" ON "public"."BankPayment"("externalId");

-- AddForeignKey
ALTER TABLE "public"."BankPayment" ADD CONSTRAINT "BankPayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "public"."Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
