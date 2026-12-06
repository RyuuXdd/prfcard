import { z } from "zod";
import type { GameServer as PrismaGameServer } from "@/generated/prisma/client";

export const GAME_SERVERS = [
  "Asia",
  "Global",
  "Japan",
  "Europe",
  "Korea",
  "Foundry",
] as const;

export type GameServer = (typeof GAME_SERVERS)[number];

export type ServerStockMap = Record<GameServer, number>;

export const MAX_GIFTS_PER_CARD_INSTANCE = 3;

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

const LOWERCASE_TO_DISPLAY: Record<string, GameServer> = {
  asia: "Asia",
  global: "Global",
  japan: "Japan",
  europe: "Europe",
  korea: "Korea",
  foundry: "Foundry",
};

export function toPrismaGameServer(server: GameServer): PrismaGameServer {
  return DISPLAY_TO_PRISMA[server];
}

export function fromPrismaGameServer(server: PrismaGameServer): GameServer {
  return PRISMA_TO_DISPLAY[server];
}

export function normalizeGameServer(raw: string): GameServer | null {
  return LOWERCASE_TO_DISPLAY[raw.trim().toLowerCase()] ?? null;
}

export const gameServerSchema = z
  .string()
  .trim()
  .transform((val) => normalizeGameServer(val))
  .refine((val): val is GameServer => val !== null, {
    message:
      "Game Server must be one of Asia, Global, Japan, Europe, Korea, or Foundry.",
  });

export function createEmptyServerStockMap(): ServerStockMap {
  return {
    Asia: 0,
    Global: 0,
    Japan: 0,
    Europe: 0,
    Korea: 0,
    Foundry: 0,
  };
}

export function getAvailableServers(stock: ServerStockMap): GameServer[] {
  return GAME_SERVERS.filter((server) => stock[server] > 0);
}
