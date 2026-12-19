import type { PrismaClient } from "@/generated/prisma/client";

export async function resetStorefrontTables(prisma: PrismaClient): Promise<void> {
  await prisma.cardInstance.deleteMany();
  await prisma.holderAccount.deleteMany();
  await prisma.profileCardTag.deleteMany();
  await prisma.profileCard.deleteMany();
  await prisma.tag.deleteMany();
  await prisma.$executeRaw`
    SELECT setval(pg_get_serial_sequence('profile_card', 'codeNumber'), 1, false)
  `;
}
