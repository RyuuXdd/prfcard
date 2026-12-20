import { describe, expect, it } from "vitest";
import {
  SELLER_SESSION_ABSOLUTE_LIFETIME_MS,
  SellerAuthService,
  SellerAuthorizationError,
  type SellerSessionGateway,
} from "@/modules/identity/seller-auth.service";
import { FakeClock } from "@/shared/clock/fake-clock";

describe("SellerAuthService authorization boundary", () => {
  const clock = new FakeClock(new Date("2026-12-06T12:00:00.000Z"));

  it("returns UNAUTHENTICATED when no active session exists", async () => {
    const gateway: SellerSessionGateway = {
      async getSession() {
        return null;
      },
    };
    const service = new SellerAuthService(gateway, clock);

    await expect(service.requireSeller(new Headers())).rejects.toMatchObject({
      name: "SellerAuthorizationError",
      code: "UNAUTHENTICATED",
    });
  });

  it("returns FORBIDDEN when authenticated user does not have SELLER role", async () => {
    const gateway: SellerSessionGateway = {
      async getSession() {
        return {
          sessionId: "sess-1",
          expiresAt: new Date("2026-12-07T12:00:00.000Z"),
          user: {
            id: "user-1",
            email: "user@example.com",
            name: "Standard User",
            role: "NONE",
          },
        };
      },
    };
    const service = new SellerAuthService(gateway, clock);

    await expect(service.requireSeller(new Headers())).rejects.toBeInstanceOf(
      SellerAuthorizationError,
    );
    await expect(service.requireSeller(new Headers())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("returns UNAUTHENTICATED when session has expired according to injected Clock", async () => {
    const gateway: SellerSessionGateway = {
      async getSession() {
        return {
          sessionId: "sess-expired",
          expiresAt: new Date("2026-12-06T11:59:59.000Z"),
          user: {
            id: "seller-1",
            email: "seller@prfcard.local",
            name: "prfcard Seller",
            role: "SELLER",
          },
        };
      },
    };
    const service = new SellerAuthService(gateway, clock);

    await expect(service.requireSeller(new Headers())).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("returns UNAUTHENTICATED when session exceeds 24h absolute lifetime even if sliding expiresAt is in the future", async () => {
    const createdAt = new Date(
      clock.now().getTime() - SELLER_SESSION_ABSOLUTE_LIFETIME_MS,
    );
    const gateway: SellerSessionGateway = {
      async getSession() {
        return {
          sessionId: "sess-old",
          createdAt,
          expiresAt: new Date("2026-12-06T15:00:00.000Z"),
          user: {
            id: "seller-1",
            email: "seller@prfcard.local",
            name: "prfcard Seller",
            role: "SELLER",
          },
        };
      },
    };
    const service = new SellerAuthService(gateway, clock);

    await expect(service.requireSeller(new Headers())).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("enforces TWO_FACTOR_SETUP_REQUIRED when requireTwoFactor is true unless explicitly bypassed for setup", async () => {
    const gateway: SellerSessionGateway = {
      async getSession() {
        return {
          sessionId: "sess-no-2fa",
          createdAt: new Date("2026-12-06T11:30:00.000Z"),
          expiresAt: new Date("2026-12-06T15:00:00.000Z"),
          user: {
            id: "seller-1",
            email: "seller@prfcard.local",
            name: "prfcard Seller",
            role: "SELLER",
            twoFactorEnabled: false,
          },
        };
      },
    };
    const service = new SellerAuthService(gateway, clock, {
      requireTwoFactor: true,
    });

    await expect(service.requireSeller(new Headers())).rejects.toMatchObject({
      code: "TWO_FACTOR_SETUP_REQUIRED",
    });

    const allowedForSetup = await service.requireSeller(new Headers(), {
      allowWithoutTwoFactor: true,
    });
    expect(allowedForSetup.seller.role).toBe("SELLER");
  });

  it("returns Seller session when user holds SELLER role and session is active", async () => {
    const gateway: SellerSessionGateway = {
      async getSession() {
        return {
          sessionId: "sess-active",
          createdAt: new Date("2026-12-06T11:00:00.000Z"),
          expiresAt: new Date("2026-12-06T13:00:00.000Z"),
          user: {
            id: "seller-1",
            email: "seller@prfcard.local",
            name: "prfcard Seller",
            role: "SELLER",
            twoFactorEnabled: true,
          },
        };
      },
    };
    const service = new SellerAuthService(gateway, clock, {
      requireTwoFactor: true,
    });

    const seller = await service.requireSeller(new Headers());
    expect(seller).toEqual({
      sessionId: "sess-active",
      expiresAt: new Date("2026-12-06T13:00:00.000Z"),
      seller: {
        id: "seller-1",
        email: "seller@prfcard.local",
        name: "prfcard Seller",
        role: "SELLER",
        twoFactorEnabled: true,
      },
    });
  });
});
