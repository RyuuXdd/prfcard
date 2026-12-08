import { describe, expect, it } from "vitest";
import {
  BuyerAuthService,
  BuyerAuthorizationError,
} from "@/modules/identity/buyer-auth.service";
import type {
  ActiveSession,
  SellerSessionGateway,
} from "@/modules/identity/seller-auth.service";
import { FakeClock } from "@/shared/clock/fake-clock";

function makeGateway(session: ActiveSession | null): SellerSessionGateway {
  return {
    async getSession() {
      return session;
    },
  };
}

describe("BuyerAuthService", () => {
  const now = new Date("2026-12-08T12:00:00.000Z");

  it("rejects unauthenticated requests with UNAUTHENTICATED", async () => {
    const service = new BuyerAuthService(makeGateway(null), new FakeClock(now));
    await expect(service.requireBuyer(new Headers())).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
    expect(await service.getAuthenticatedBuyer(new Headers())).toBeNull();
  });

  it("rejects expired Buyer sessions with UNAUTHENTICATED", async () => {
    const service = new BuyerAuthService(
      makeGateway({
        sessionId: "sess_1",
        expiresAt: new Date("2026-12-08T11:59:59.000Z"),
        user: {
          id: "buyer_1",
          email: "buyer@example.com",
          name: "Buyer",
          role: "BUYER",
          emailVerified: true,
        },
      }),
      new FakeClock(now),
    );
    await expect(service.requireBuyer(new Headers())).rejects.toBeInstanceOf(
      BuyerAuthorizationError,
    );
  });

  it("rejects SELLER accounts from Buyer-scoped endpoints with FORBIDDEN", async () => {
    const service = new BuyerAuthService(
      makeGateway({
        sessionId: "sess_seller",
        expiresAt: new Date("2026-12-08T13:00:00.000Z"),
        user: {
          id: "seller_1",
          email: "seller@prfcard.local",
          name: "Seller",
          role: "SELLER",
          emailVerified: true,
        },
      }),
      new FakeClock(now),
    );
    await expect(service.requireBuyer(new Headers())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("returns verified Buyer session including emailVerified flag", async () => {
    const service = new BuyerAuthService(
      makeGateway({
        sessionId: "sess_buyer",
        expiresAt: new Date("2026-12-08T13:00:00.000Z"),
        user: {
          id: "buyer_1",
          email: "buyer@example.com",
          name: "Hero Buyer",
          role: "BUYER",
          emailVerified: false,
        },
      }),
      new FakeClock(now),
    );

    const verified = await service.requireBuyer(new Headers());
    expect(verified.buyer).toEqual({
      id: "buyer_1",
      email: "buyer@example.com",
      name: "Hero Buyer",
      role: "BUYER",
      emailVerified: false,
    });
  });
});
