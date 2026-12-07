-- CreateEnum
CREATE TYPE "PaymentReviewReason" AS ENUM ('LATE_TRANSFER', 'AMOUNT_MISMATCH', 'STOCK_CONFLICT', 'ORDER_CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentReconciliationOutcome" AS ENUM ('PAID_ON_TIME', 'AUTO_RECOVERED', 'PAYMENT_REVIEW', 'UNMATCHED');

-- CreateEnum
CREATE TYPE "PaymentReviewResolution" AS ENUM ('APPROVED_PAID', 'ROUTED_TO_REFUND');

-- AlterTable
ALTER TABLE "order"
ADD COLUMN "paymentReviewReason" "PaymentReviewReason",
ADD COLUMN "paymentReviewResolution" "PaymentReviewResolution",
ADD COLUMN "paymentReviewResolutionNotes" TEXT,
ADD COLUMN "paymentReviewResolvedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "payment_transaction" (
    "id" TEXT NOT NULL,
    "uniqueTransactionId" TEXT NOT NULL,
    "orderId" TEXT,
    "matchedOrderCode" TEXT,
    "amountVnd" INTEGER NOT NULL,
    "transferContent" TEXT NOT NULL,
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "bankAccountNo" TEXT,
    "outcome" "PaymentReconciliationOutcome" NOT NULL,
    "reviewReason" "PaymentReviewReason",
    "rawPayload" JSONB,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_transaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_transaction_uniqueTransactionId_key" ON "payment_transaction"("uniqueTransactionId");

-- CreateIndex
CREATE INDEX "payment_transaction_orderId_idx" ON "payment_transaction"("orderId");

-- CreateIndex
CREATE INDEX "payment_transaction_receivedAt_idx" ON "payment_transaction"("receivedAt");

-- AddForeignKey
ALTER TABLE "payment_transaction" ADD CONSTRAINT "payment_transaction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
