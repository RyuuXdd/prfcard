import type { PrismaClient } from "@/generated/prisma/client";

export async function resetStorefrontTables(prisma: PrismaClient): Promise<void> {
  await prisma.sellerNotification.deleteMany();
  await prisma.refundRecord.deleteMany();
  await prisma.orderItemIgnHistory.deleteMany();
  await prisma.orderEvent.deleteMany();
  await prisma.paymentTransaction.deleteMany();
  await prisma.stockReservation.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.cardInstance.deleteMany();
  await prisma.holderAccount.deleteMany();
  await prisma.profileCardTag.deleteMany();
  await prisma.profileCard.deleteMany();
  await prisma.tag.deleteMany();
}
