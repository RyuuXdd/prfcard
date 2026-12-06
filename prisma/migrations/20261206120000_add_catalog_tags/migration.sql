-- CreateTable
CREATE TABLE "tag" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profile_card" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "priceUsdCents" INTEGER NOT NULL,
    "priceVnd" INTEGER NOT NULL,
    "previewImageKey" TEXT NOT NULL,
    "previewImageUrl" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "profile_card_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profile_card_tag" (
    "profileCardId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,

    CONSTRAINT "profile_card_tag_pkey" PRIMARY KEY ("profileCardId","tagId")
);

-- CreateIndex
CREATE UNIQUE INDEX "tag_slug_key" ON "tag"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "profile_card_slug_key" ON "profile_card"("slug");

-- CreateIndex
CREATE INDEX "profile_card_archivedAt_idx" ON "profile_card"("archivedAt");

-- CreateIndex
CREATE INDEX "profile_card_tag_tagId_idx" ON "profile_card_tag"("tagId");

-- AddForeignKey
ALTER TABLE "profile_card_tag" ADD CONSTRAINT "profile_card_tag_profileCardId_fkey" FOREIGN KEY ("profileCardId") REFERENCES "profile_card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_card_tag" ADD CONSTRAINT "profile_card_tag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;
