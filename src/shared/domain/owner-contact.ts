/**
 * Immutable canonical Owner contact & identity constants.
 *
 * These values are intentionally locked in source code (never configurable via
 * database records, URL parameters, API payloads, or runtime environment
 * variables) so that no external configuration or injection can silently
 * replace the Owner's official Discord handle, DM link, or Gallery invite.
 */
export const OWNER_DISPLAY_NAME = "RyuuXdd" as const;
export const OWNER_DISCORD_HANDLE = "@ryuuxdd" as const;
export const OWNER_DISCORD_USER_ID = "664009119006720020" as const;
export const OWNER_DISCORD_CONTACT_URL =
  "https://discord.com/users/664009119006720020" as const;
export const OWNER_DISCORD_GALLERY_URL =
  "https://discord.gg/gBqkQa8VV" as const;

export const OWNER_CONTACT = Object.freeze({
  displayName: OWNER_DISPLAY_NAME,
  discordHandle: OWNER_DISCORD_HANDLE,
  discordUserId: OWNER_DISCORD_USER_ID,
  discordContactUrl: OWNER_DISCORD_CONTACT_URL,
  discordGalleryUrl: OWNER_DISCORD_GALLERY_URL,
} as const);
