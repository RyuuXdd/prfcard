import type { Clock } from "@/shared/clock/clock";
import { systemClock } from "@/shared/clock/clock";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface SentEmailRecord extends EmailMessage {
  sentAt: Date;
}

export interface EmailPort {
  send(message: EmailMessage): Promise<void>;
}

export class InMemoryEmailFake implements EmailPort {
  public readonly sentMessages: SentEmailRecord[] = [];
  private nextError: Error | null = null;

  constructor(private readonly clock: Clock = systemClock) {}

  failNextWith(error: Error): void {
    this.nextError = error;
  }

  async send(message: EmailMessage): Promise<void> {
    if (this.nextError) {
      const error = this.nextError;
      this.nextError = null;
      throw error;
    }

    this.sentMessages.push({
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      sentAt: this.clock.now(),
    });
  }

  clear(): void {
    this.sentMessages.length = 0;
  }
}
