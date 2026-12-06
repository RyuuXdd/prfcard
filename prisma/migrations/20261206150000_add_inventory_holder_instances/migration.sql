-- CreateEnum
CREATE TYPE "GameServer" AS ENUM ('ASIA', 'GLOBAL', 'JAPAN', 'EUROPE', 'KOREA', 'FOUNDRY');

-- CreateTable
CREATE TABLE "holder_account" (
    "id" TEXT NOT NULL,
    "gameServer" "GameServer" NOT NULL,
    "inGameName" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "holder_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_instance" (
    "id" TEXT NOT NULL,
    "profileCardId" TEXT NOT NULL,
    "holderAccountId" TEXT NOT NULL,
    "gameServer" "GameServer" NOT NULL,
    "remainingGifts" INTEGER NOT NULL,
    "lastRefilledAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "card_instance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "card_instance_remainingGifts_check" CHECK ("remainingGifts" >= 0 AND "remainingGifts" <= 3)
);

-- CreateIndex
CREATE INDEX "holder_account_gameServer_archivedAt_idx" ON "holder_account"("gameServer", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "card_instance_profileCardId_holderAccountId_key" ON "card_instance"("profileCardId", "holderAccountId");

-- CreateIndex
CREATE INDEX "card_instance_profileCardId_gameServer_archivedAt_idx" ON "card_instance"("profileCardId", "gameServer", "archivedAt");

-- CreateIndex
CREATE INDEX "card_instance_holderAccountId_idx" ON "card_instance"("holderAccountId");

-- AddForeignKey
ALTER TABLE "card_instance" ADD CONSTRAINT "card_instance_profileCardId_fkey" FOREIGN KEY ("profileCardId") REFERENCES "profile_card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_instance" ADD CONSTRAINT "card_instance_holderAccountId_fkey" FOREIGN KEY ("holderAccountId") REFERENCES "holder_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
