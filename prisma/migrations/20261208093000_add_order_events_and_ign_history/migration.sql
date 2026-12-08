-- CreateEnum
CREATE TYPE "OrderEventType" AS ENUM (
    'ORDER_CREATED',
    'ORDER_PAID',
    'ORDER_PAYMENT_REVIEW',
    'ORDER_EXPIRED',
    'ORDER_CANCELLED',
    'ORDER_REFUNDED',
    'BUYER_IGN_UPDATED',
    'ITEM_FRIEND_REQUEST_SENT',
    'ITEM_GIFTED',
    'ITEM_REFUNDED'
);

-- CreateTable
CREATE TABLE "order_item_ign_history" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "previousIgn" TEXT NOT NULL,
    "newIgn" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_item_ign_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_event" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT,
    "eventType" "OrderEventType" NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "order_item_ign_history_orderItemId_changedAt_idx" ON "order_item_ign_history"("orderItemId", "changedAt");

-- CreateIndex
CREATE INDEX "order_item_ign_history_orderId_changedAt_idx" ON "order_item_ign_history"("orderId", "changedAt");

-- CreateIndex
CREATE INDEX "order_event_orderId_createdAt_idx" ON "order_event"("orderId", "createdAt");

-- AddForeignKey
ALTER TABLE "order_item_ign_history" ADD CONSTRAINT "order_item_ign_history_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_item_ign_history" ADD CONSTRAINT "order_item_ign_history_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "order_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_event" ADD CONSTRAINT "order_event_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_event" ADD CONSTRAINT "order_event_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "order_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;
