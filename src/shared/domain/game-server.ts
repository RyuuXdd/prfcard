import { z } from "zod";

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
export const MAX_CARDS_PER_HOLDER_ACCOUNT = 10;

const LOWERCASE_TO_DISPLAY: Record<string, GameServer> = {
  asia: "Asia",
  global: "Global",
  japan: "Japan",
  europe: "Europe",
  korea: "Korea",
  foundry: "Foundry",
};

export function normalizeGameServer(raw: string): GameServer | null {
  return LOWERCASE_TO_DISPLAY[raw.trim().toLowerCase()] ?? null;
}

export function matchGameServersInQuery(query: string): GameServer[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length >= 3);

  if (tokens.length === 0) {
    return [];
  }

  return GAME_SERVERS.filter((server) => {
    const lower = server.toLowerCase();
    return tokens.some((token) => lower.includes(token));
  });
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

export function getTotalServerStock(stock: ServerStockMap): number {
  return GAME_SERVERS.reduce((sum, server) => sum + Math.max(0, stock[server]), 0);
}
