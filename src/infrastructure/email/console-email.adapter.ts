import type { EmailMessage, EmailPort } from "@/shared/ports/email.port";

export class ConsoleEmailAdapter implements EmailPort {
  async send(message: EmailMessage): Promise<void> {
    if (process.env["NODE_ENV"] !== "test") {
      console.info(
        `[prfcard:email] To=${message.to} Subject="${message.subject}"\n${message.text}`,
      );
    }
  }
}

let sharedEmailPort: EmailPort | null = null;

export function getEmailPort(): EmailPort {
  if (!sharedEmailPort) {
    sharedEmailPort = new ConsoleEmailAdapter();
  }
  return sharedEmailPort;
}
