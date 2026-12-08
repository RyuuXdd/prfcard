-- CreateTable
CREATE TABLE "refund_record" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "refundTransactionRef" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "stockRestored" BOOLEAN NOT NULL,
    "restoredCopies" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "refund_record_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "refund_record_amount_positive_check" CHECK ("amount" > 0),
    CONSTRAINT "refund_record_restored_copies_non_negative_check" CHECK ("restoredCopies" >= 0)
);

-- CreateIndex
CREATE INDEX "refund_record_orderId_createdAt_idx" ON "refund_record"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "refund_record_orderItemId_idx" ON "refund_record"("orderItemId");

-- AddForeignKey
ALTER TABLE "refund_record" ADD CONSTRAINT "refund_record_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refund_record" ADD CONSTRAINT "refund_record_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "order_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;
