import { describe, expect, it } from "vitest";
import { FakeClock } from "@/shared/clock/fake-clock";
import { SystemClock } from "@/shared/clock/clock";

describe("Clock abstraction", () => {
  it("FakeClock returns deterministic initial time and advances cleanly", () => {
    const start = new Date("2026-12-06T10:00:00.000Z");
    const clock = new FakeClock(start);

    expect(clock.now().toISOString()).toBe("2026-12-06T10:00:00.000Z");

    clock.advanceByMs(15 * 60 * 1000);
    expect(clock.now().toISOString()).toBe("2026-12-06T10:15:00.000Z");

    clock.setNow(new Date("2026-12-07T00:00:00.000Z"));
    expect(clock.now().toISOString()).toBe("2026-12-07T00:00:00.000Z");
  });

  it("FakeClock returns defensive Date copies so external mutation does not corrupt clock state", () => {
    const clock = new FakeClock(new Date("2026-12-06T10:00:00.000Z"));
    const snapshot = clock.now();
    snapshot.setUTCFullYear(2099);

    expect(clock.now().toISOString()).toBe("2026-12-06T10:00:00.000Z");
  });

  it("SystemClock returns current Date instance", () => {
    const clock = new SystemClock();
    const before = Date.now();
    const current = clock.now().getTime();
    const after = Date.now();

    expect(current).toBeGreaterThanOrEqual(before);
    expect(current).toBeLessThanOrEqual(after);
  });
});
