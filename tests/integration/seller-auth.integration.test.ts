import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bootstrapSellerAccount,
  createAuth,
  createSellerAuthService,
  type AppAuth,
} from "@/modules/identity/auth";
import { SellerAuthorizationError } from "@/modules/identity/seller-auth.service";
import { FakeClock } from "@/shared/clock/fake-clock";
import type { DatabaseConnection } from "@/infrastructure/db/prisma";
import { createTestDb, resetIdentityTables } from "./helpers/test-db";

const TEST_SECRET = "integration-test-secret-with-at-least-32-characters";
const TEST_BASE_URL = "http://localhost:3000";

function extractCookieHeader(response: Response): string {
  const setCookies = response.headers.getSetCookie();
  return setCookies.map((cookie) => cookie.split(";")[0] ?? "").join("; ");
}

describe("Seller authentication & database-backed sessions (real PostgreSQL)", () => {
  let db: DatabaseConnection;
  let auth: AppAuth;

  beforeAll(() => {
    db = createTestDb();
    auth = createAuth(db.prisma, {
      secret: TEST_SECRET,
      baseURL: TEST_BASE_URL,
      enableNextCookies: false,
    });
  });

  beforeEach(async () => {
    await resetIdentityTables(db);
  });

  afterAll(async () => {
    await db.disconnect();
  });

  it("bootstraps the sole Seller account idempotently in PostgreSQL", async () => {
    const first = await bootstrapSellerAccount(db.prisma, auth, {
      email: "seller@prfcard.test",
      password: "SellerPassword123!",
      name: "prfcard Seller",
    });

    expect(first.created).toBe(true);
    expect(first.seller.role).toBe("SELLER");

    const second = await bootstrapSellerAccount(db.prisma, auth, {
      email: "SELLER@prfcard.test",
      password: "SellerPassword123!",
      name: "prfcard Seller",
    });

    expect(second.created).toBe(false);
    expect(second.seller.id).toBe(first.seller.id);

    const userCount = await db.prisma.user.count();
    expect(userCount).toBe(1);

    await expect(
      bootstrapSellerAccount(db.prisma, auth, {
        email: "second-seller@prfcard.test",
        password: "AnotherSellerPassword123!",
        name: "Second Seller",
      }),
    ).rejects.toThrow(/sole Seller account/);

    expect(await db.prisma.user.count()).toBe(1);
  });

  it("forces public sign-up accounts to BUYER role and prevents Seller privilege escalation", async () => {
    const response = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "attacker@example.com",
          password: "AttackerPassword123!",
          name: "Attacker",
          role: "SELLER",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const created = await db.prisma.user.findUniqueOrThrow({
      where: { email: "attacker@example.com" },
    });
    expect(created.role).toBe("BUYER");
    expect(created.emailVerified).toBe(false);

    const cookieHeader = extractCookieHeader(response);
    const sellerAuth = createSellerAuthService(auth, new FakeClock(new Date()));
    await expect(
      sellerAuth.requireSeller(new Headers({ cookie: cookieHeader })),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("authenticates Seller via HTTP auth seam, persists DB session, enforces protected access, and revokes on sign-out", async () => {
    await bootstrapSellerAccount(db.prisma, auth, {
      email: "seller@prfcard.test",
      password: "SellerPassword123!",
      name: "prfcard Seller",
    });

    const clock = new FakeClock(new Date());
    const sellerAuth = createSellerAuthService(auth, clock);

    await expect(sellerAuth.requireSeller(new Headers())).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    const signInResponse = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "seller@prfcard.test",
          password: "SellerPassword123!",
        }),
      }),
    );

    expect(signInResponse.status).toBe(200);
    const cookieHeader = extractCookieHeader(signInResponse);
    expect(cookieHeader).not.toBe("");

    const dbSessions = await db.prisma.session.findMany();
    expect(dbSessions).toHaveLength(1);

    const verified = await sellerAuth.requireSeller(
      new Headers({ cookie: cookieHeader }),
    );
    expect(verified.seller.email).toBe("seller@prfcard.test");
    expect(verified.seller.role).toBe("SELLER");

    const signOutResponse = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-out`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify({}),
      }),
    );
    expect(signOutResponse.status).toBe(200);

    expect(await db.prisma.session.count()).toBe(0);

    await expect(
      sellerAuth.requireSeller(new Headers({ cookie: cookieHeader })),
    ).rejects.toBeInstanceOf(SellerAuthorizationError);
  });

  it("forbids non-Seller authenticated accounts from Seller-only resources", async () => {
    const context = await auth.$context;
    const hashedPassword = await context.password.hash("BuyerPassword123!");
    const buyer = await context.internalAdapter.createUser(
      {
        email: "buyer@prfcard.test",
        name: "Buyer",
        emailVerified: true,
        role: "BUYER",
      },
      { method: "email-password" },
    );
    await context.internalAdapter.linkAccount({
      accountId: buyer.id,
      providerId: "credential",
      userId: buyer.id,
      password: hashedPassword,
    });

    const signInResponse = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "buyer@prfcard.test",
          password: "BuyerPassword123!",
        }),
      }),
    );
    expect(signInResponse.status).toBe(200);
    const cookieHeader = extractCookieHeader(signInResponse);

    const sellerAuth = createSellerAuthService(auth, new FakeClock(new Date()));
    await expect(
      sellerAuth.requireSeller(new Headers({ cookie: cookieHeader })),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
