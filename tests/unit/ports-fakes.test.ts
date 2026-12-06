import { describe, expect, it } from "vitest";
import { FakeClock } from "@/shared/clock/fake-clock";
import { InMemoryEmailFake } from "@/shared/ports/email.port";
import { InMemoryDiscordFake } from "@/shared/ports/discord.port";
import { InMemoryStorageFake } from "@/shared/ports/storage.port";

describe("Outbound port test fakes", () => {
  it("InMemoryEmailFake records sent emails with timestamps from injected Clock", async () => {
    const clock = new FakeClock(new Date("2026-12-06T12:00:00.000Z"));
    const email = new InMemoryEmailFake(clock);

    await email.send({
      to: "buyer@example.com",
      subject: "Order Tracking Link",
      text: "Track your order",
    });

    expect(email.sentMessages).toHaveLength(1);
    expect(email.sentMessages[0]).toEqual({
      to: "buyer@example.com",
      subject: "Order Tracking Link",
      text: "Track your order",
      html: undefined,
      sentAt: new Date("2026-12-06T12:00:00.000Z"),
    });

    email.clear();
    expect(email.sentMessages).toHaveLength(0);
  });

  it("InMemoryDiscordFake records alerts and supports simulated failure injection", async () => {
    const clock = new FakeClock(new Date("2026-12-06T12:05:00.000Z"));
    const discord = new InMemoryDiscordFake(clock);

    await discord.sendAlert({
      title: "Order Paid",
      description: "Order #ORD-1 paid",
    });

    expect(discord.sentAlerts).toHaveLength(1);
    expect(discord.sentAlerts[0]?.title).toBe("Order Paid");
    expect(discord.sentAlerts[0]?.sentAt.toISOString()).toBe(
      "2026-12-06T12:05:00.000Z",
    );

    discord.failNextWith(new Error("Discord 503"));
    await expect(
      discord.sendAlert({ title: "Payment Review", description: "Late transfer" }),
    ).rejects.toThrow("Discord 503");

    expect(discord.sentAlerts).toHaveLength(1);
  });

  it("InMemoryStorageFake puts, retrieves, and deletes binary objects", async () => {
    const storage = new InMemoryStorageFake();
    const payload = Buffer.from("watermarked-preview-bytes");

    const stored = await storage.put({
      key: "cards/preview-1.png",
      body: payload,
      contentType: "image/png",
    });

    expect(stored.key).toBe("cards/preview-1.png");
    expect(stored.publicUrl).toContain("cards/preview-1.png");

    const loaded = await storage.get("cards/preview-1.png");
    expect(loaded?.contentType).toBe("image/png");
    expect(loaded?.body.toString()).toBe("watermarked-preview-bytes");

    await storage.delete("cards/preview-1.png");
    expect(await storage.get("cards/preview-1.png")).toBeNull();
  });
});
