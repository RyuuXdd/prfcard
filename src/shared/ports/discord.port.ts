import type { Clock } from "@/shared/clock/clock";
import { systemClock } from "@/shared/clock/clock";

export interface DiscordAlertPayload {
  title: string;
  description: string;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}

export interface SentDiscordAlertRecord extends DiscordAlertPayload {
  sentAt: Date;
}

export interface DiscordNotificationPort {
  sendAlert(payload: DiscordAlertPayload): Promise<void>;
}

export class InMemoryDiscordFake implements DiscordNotificationPort {
  public readonly sentAlerts: SentDiscordAlertRecord[] = [];
  private nextError: Error | null = null;

  constructor(private readonly clock: Clock = systemClock) {}

  failNextWith(error: Error): void {
    this.nextError = error;
  }

  async sendAlert(payload: DiscordAlertPayload): Promise<void> {
    if (this.nextError) {
      const error = this.nextError;
      this.nextError = null;
      throw error;
    }

    this.sentAlerts.push({
      ...payload,
      sentAt: this.clock.now(),
    });
  }

  clear(): void {
    this.sentAlerts.length = 0;
  }
}
