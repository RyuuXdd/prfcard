export const GAME_SERVERS = [
  "Asia",
  "Global",
  "Japan",
  "Europe",
  "Korea",
  "Foundry",
] as const;

export type GameServer = (typeof GAME_SERVERS)[number];
