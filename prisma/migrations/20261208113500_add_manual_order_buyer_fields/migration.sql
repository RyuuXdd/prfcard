-- AlterEnum
ALTER TYPE "OrderEventType" ADD VALUE 'RESERVATION_EXTENDED';

-- AlterTable
ALTER TABLE "order"
ADD COLUMN "buyerName" TEXT,
ADD COLUMN "buyerDiscordId" TEXT;
