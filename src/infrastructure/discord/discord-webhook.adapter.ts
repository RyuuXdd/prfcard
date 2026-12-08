import { z } from "zod";
import type {
  DiscordAlertPayload,
  DiscordNotificationPort,
} from "@/shared/ports/discord.port";

const DISCORD_TIMEOUT_MS = 5_000;

export function getDiscordWebhookUrl(
  source: Record<string, string | undefined> = process.env,
): string | null {
  const raw = source["DISCORD_WEBHOOK_URL"]?.trim();
  if (!raw) {
    return null;
  }
  const parsed = z.url().safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export class DiscordWebhookAdapter implements DiscordNotificationPort {
  constructor(
    private readonly getWebhookUrl: () => string | null = () =>
      getDiscordWebhookUrl(),
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs: number = DISCORD_TIMEOUT_MS,
  ) {}

  async sendAlert(payload: DiscordAlertPayload): Promise<void> {
    const webhookUrl = this.getWebhookUrl();
    if (!webhookUrl) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          embeds: [
            {
              title: payload.title,
              description: payload.description,
              fields: payload.fields ?? [],
            },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        // Never include the private webhook URL in thrown error messages or logs.
        throw new Error(
          `Discord webhook delivery failed with HTTP ${response.status}.`,
        );
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error("Discord webhook request timed out.");
      }
      if (
        error instanceof Error &&
        error.message.startsWith("Discord webhook")
      ) {
        throw error;
      }
      throw new Error("Discord webhook delivery failed due to a network error.");
    } finally {
      clearTimeout(timer);
    }
  }
}

let cachedDiscordAdapter: DiscordNotificationPort | null = null;

export function getDiscordNotificationPort(): DiscordNotificationPort {
  if (!cachedDiscordAdapter) {
    cachedDiscordAdapter = new DiscordWebhookAdapter();
  }
  return cachedDiscordAdapter;
}
