import type { Clock } from "./clock";

export class FakeClock implements Clock {
  private currentMs: number;

  constructor(initial: Date = new Date("2026-01-01T00:00:00.000Z")) {
    this.currentMs = initial.getTime();
  }

  now(): Date {
    return new Date(this.currentMs);
  }

  setNow(next: Date): void {
    this.currentMs = next.getTime();
  }

  advanceByMs(deltaMs: number): void {
    this.currentMs += deltaMs;
  }

  advanceByMinutes(minutes: number): void {
    this.advanceByMs(minutes * 60 * 1000);
  }
}
