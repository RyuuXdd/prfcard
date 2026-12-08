-- CreateEnum
CREATE TYPE "SellerNotificationType" AS ENUM ('ORDER_PAID', 'ORDER_PAYMENT_REVIEW', 'BUYER_IGN_UPDATED');

-- CreateTable
CREATE TABLE "seller_notification" (
    "id" TEXT NOT NULL,
    "type" "SellerNotificationType" NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seller_notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "seller_notification_isRead_createdAt_idx" ON "seller_notification"("isRead", "createdAt");

-- CreateIndex
CREATE INDEX "seller_notification_orderId_createdAt_idx" ON "seller_notification"("orderId", "createdAt");

-- AddForeignKey
ALTER TABLE "seller_notification" ADD CONSTRAINT "seller_notification_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
