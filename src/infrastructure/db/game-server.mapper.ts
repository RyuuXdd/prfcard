import type { GameServer as PrismaGameServer } from "@/generated/prisma/client";
import type { GameServer } from "@/shared/domain/game-server";

const DISPLAY_TO_PRISMA: Record<GameServer, PrismaGameServer> = {
  Asia: "ASIA",
  Global: "GLOBAL",
  Japan: "JAPAN",
  Europe: "EUROPE",
  Korea: "KOREA",
  Foundry: "FOUNDRY",
};

const PRISMA_TO_DISPLAY: Record<PrismaGameServer, GameServer> = {
  ASIA: "Asia",
  GLOBAL: "Global",
  JAPAN: "Japan",
  EUROPE: "Europe",
  KOREA: "Korea",
  FOUNDRY: "Foundry",
};

export function toPrismaGameServer(server: GameServer): PrismaGameServer {
  return DISPLAY_TO_PRISMA[server];
}

export function fromPrismaGameServer(server: PrismaGameServer): GameServer {
  return PRISMA_TO_DISPLAY[server];
}
