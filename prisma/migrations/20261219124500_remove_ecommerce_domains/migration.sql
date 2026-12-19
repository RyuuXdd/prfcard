-- DropForeignKey
ALTER TABLE "order" DROP CONSTRAINT "order_userId_fkey";

-- DropForeignKey
ALTER TABLE "order_item" DROP CONSTRAINT "order_item_orderId_fkey";

-- DropForeignKey
ALTER TABLE "order_item" DROP CONSTRAINT "order_item_profileCardId_fkey";

-- DropForeignKey
ALTER TABLE "order_item" DROP CONSTRAINT "order_item_cardInstanceId_fkey";

-- DropForeignKey
ALTER TABLE "order_item" DROP CONSTRAINT "order_item_holderAccountId_fkey";

-- DropForeignKey
ALTER TABLE "stock_reservation" DROP CONSTRAINT "stock_reservation_orderId_fkey";

-- DropForeignKey
ALTER TABLE "stock_reservation" DROP CONSTRAINT "stock_reservation_orderItemId_fkey";

-- DropForeignKey
ALTER TABLE "stock_reservation" DROP CONSTRAINT "stock_reservation_cardInstanceId_fkey";

-- DropForeignKey
ALTER TABLE "payment_transaction" DROP CONSTRAINT "payment_transaction_orderId_fkey";

-- DropForeignKey
ALTER TABLE "order_item_ign_history" DROP CONSTRAINT "order_item_ign_history_orderId_fkey";

-- DropForeignKey
ALTER TABLE "order_item_ign_history" DROP CONSTRAINT "order_item_ign_history_orderItemId_fkey";

-- DropForeignKey
ALTER TABLE "order_event" DROP CONSTRAINT "order_event_orderId_fkey";

-- DropForeignKey
ALTER TABLE "order_event" DROP CONSTRAINT "order_event_orderItemId_fkey";

-- DropForeignKey
ALTER TABLE "refund_record" DROP CONSTRAINT "refund_record_orderId_fkey";

-- DropForeignKey
ALTER TABLE "refund_record" DROP CONSTRAINT "refund_record_orderItemId_fkey";

-- DropForeignKey
ALTER TABLE "seller_notification" DROP CONSTRAINT "seller_notification_orderId_fkey";

-- DropTable
DROP TABLE "order";

-- DropTable
DROP TABLE "order_item";

-- DropTable
DROP TABLE "stock_reservation";

-- DropTable
DROP TABLE "payment_transaction";

-- DropTable
DROP TABLE "order_item_ign_history";

-- DropTable
DROP TABLE "order_event";

-- DropTable
DROP TABLE "refund_record";

-- DropTable
DROP TABLE "seller_notification";

-- DropEnum
DROP TYPE "SalesChannel";

-- DropEnum
DROP TYPE "OrderStatus";

-- DropEnum
DROP TYPE "OrderItemStatus";

-- DropEnum
DROP TYPE "ReservationStatus";

-- DropEnum
DROP TYPE "PaymentReviewReason";

-- DropEnum
DROP TYPE "PaymentReconciliationOutcome";

-- DropEnum
DROP TYPE "PaymentReviewResolution";

-- DropEnum
DROP TYPE "OrderEventType";

-- DropEnum
DROP TYPE "SellerNotificationType";

-- Remove legacy Buyer accounts (cascades their sessions and accounts)
DELETE FROM "user" WHERE "role" = 'BUYER';
