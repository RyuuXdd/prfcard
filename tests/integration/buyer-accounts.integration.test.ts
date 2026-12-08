import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CatalogService } from "@/modules/catalog/catalog.service";
import { WatermarkService } from "@/modules/catalog/watermark.service";
import {
  createAuth,
  createBuyerAuthService,
  createSellerAuthService,
  type AppAuth,
} from "@/modules/identity/auth";
import { convertGuestOrdersForVerifiedBuyer } from "@/modules/identity/buyer-auth.service";
import { InventoryService } from "@/modules/inventory/inventory.service";
import { OrderService } from "@/modules/orders/order.service";
import { FakeClock } from "@/shared/clock/fake-clock";
import { InMemoryEmailFake } from "@/shared/ports/email.port";
import { InMemoryStorageFake } from "@/shared/ports/storage.port";
import { resetStorefrontTables } from "./helpers/reset-db";
import { createTestDb, resetIdentityTables } from "./helpers/test-db";

const TEST_SECRET = "buyer-integration-test-secret-with-at-least-32-chars";
const TEST_BASE_URL = "http://localhost:3000";

function extractCookieHeader(response: Response): string {
  const setCookies = response.headers.getSetCookie();
  return setCookies.map((cookie) => cookie.split(";")[0] ?? "").join("; ");
}

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 36, g: 48, b: 92, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Buyer Accounts & Verified-Email Guest-to-User Conversion (real PostgreSQL)", () => {
  let db: ReturnType<typeof createTestDb>;
  let clock: FakeClock;
  let emailFake: InMemoryEmailFake;
  let auth: AppAuth;
  let catalog: CatalogService;
  let inventory: InventoryService;
  let orders: OrderService;

  beforeAll(() => {
    db = createTestDb();
  });

  beforeEach(async () => {
    await resetStorefrontTables(db.prisma);
    await resetIdentityTables(db);

    clock = new FakeClock(new Date("2026-12-08T10:00:00.000Z"));
    emailFake = new InMemoryEmailFake(clock);
    auth = createAuth(db.prisma, {
      secret: TEST_SECRET,
      baseURL: TEST_BASE_URL,
      enableNextCookies: false,
      emailPort: emailFake,
      clock,
    });
    catalog = new CatalogService(
      db.prisma,
      new InMemoryStorageFake("/api/media"),
      new WatermarkService(),
      clock,
    );
    inventory = new InventoryService(db.prisma, clock);
    orders = new OrderService(db.prisma, clock, emailFake, {
      publicBaseUrl: TEST_BASE_URL,
      vietqr: {
        bankId: "MB",
        accountNo: "0123456789",
        accountName: "PRFCARD SELLER",
      },
    });
  });

  afterAll(async () => {
    await db.disconnect();
  });

  async function seedAsiaStock() {
    const card = await catalog.createProfileCard(
      {
        title: "ML Celine Portrait",
        description: "Buyer account test card",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: [],
      },
      await makePng(),
    );
    const holder1 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "BuyerTestAsia1",
    });
    const holder2 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "BuyerTestAsia2",
    });
    await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder1.id,
      remainingGifts: 3,
    });
    await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder2.id,
      remainingGifts: 3,
    });
    return { card };
  }

  it("prevents unverified account hijacking, converts matching guest Orders automatically upon email verification (case-insensitive), links signed-in Buyer checkouts, enforces Buyer-only role, and revokes session on sign-out", async () => {
    const { card } = await seedAsiaStock();

    // 1. Place 2 guest orders for the same email (different casing) + 1 unrelated guest order
    const guestOrder1 = await orders.createWebsiteGuestOrder({
      email: "HeroBuyer@Example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "GuestIgn1" },
      ],
    });
    // Also simulate a mixed-case buyerEmail directly persisted in DB (e.g. legacy or Manual Order)
    const guestOrder2 = await orders.createWebsiteGuestOrder({
      email: "HEROBUYER@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "GuestIgn2" },
      ],
    });
    await db.prisma.order.update({
      where: { id: guestOrder2.id },
      data: { buyerEmail: "HeroBuyer@EXAMPLE.com" },
    });

    const otherGuestOrder = await orders.createWebsiteGuestOrder({
      email: "someoneelse@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "OtherIgn" },
      ],
    });

    emailFake.clear();

    // 2. Register Buyer account with matching email (even attempting role: SELLER elevation)
    const signUpRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Hero Buyer",
          email: "herobuyer@example.com",
          password: "BuyerPassword123!",
          role: "SELLER",
          callbackURL: "/account/orders",
        }),
      }),
    );
    expect(signUpRes.status).toBe(200);
    const cookieHeader = extractCookieHeader(signUpRes);
    expect(cookieHeader).not.toBe("");

    // Verification email dispatched via EmailPort
    expect(emailFake.sentMessages).toHaveLength(1);
    const verificationEmail = emailFake.sentMessages[0]!;
    expect(verificationEmail.to).toBe("herobuyer@example.com");
    const urlMatch = verificationEmail.text.match(
      /http:\/\/localhost:3000\/api\/auth\/verify-email\?[^\s]+/,
    );
    expect(urlMatch).toBeTruthy();
    const verificationUrl = urlMatch![0]!;

    // Verify Buyer session exists, role is forced BUYER, emailVerified is false, and Seller access is FORBIDDEN
    const sessionClock = new FakeClock(new Date());
    const buyerAuth = createBuyerAuthService(auth, sessionClock);
    const sellerAuth = createSellerAuthService(auth, sessionClock);

    const unverifiedBuyer = await buyerAuth.requireBuyer(
      new Headers({ cookie: cookieHeader }),
    );
    expect(unverifiedBuyer.buyer.role).toBe("BUYER");
    expect(unverifiedBuyer.buyer.emailVerified).toBe(false);

    await expect(
      sellerAuth.requireSeller(new Headers({ cookie: cookieHeader })),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // 3. HIJACKING PREVENTION: before email verification, NO guest Orders are linked or exposed!
    const ordersBeforeVerification = await orders.listOrdersForBuyer(
      unverifiedBuyer.buyer.id,
    );
    expect(ordersBeforeVerification).toHaveLength(0);

    const guest1Before = await db.prisma.order.findUniqueOrThrow({
      where: { id: guestOrder1.id },
    });
    expect(guest1Before.userId).toBeNull();

    // Even direct call to conversion helper refuses while emailVerified === false
    const refusedConversion = await convertGuestOrdersForVerifiedBuyer(
      db.prisma,
      clock,
      unverifiedBuyer.buyer.id,
      "herobuyer@example.com",
    );
    expect(refusedConversion.convertedCount).toBe(0);

    // 4. Verify email via Better Auth verification URL -> triggers automatic Guest-to-User conversion!
    const verifyRes = await auth.handler(
      new Request(verificationUrl, {
        method: "GET",
        headers: { cookie: cookieHeader },
      }),
    );
    expect([200, 302]).toContain(verifyRes.status);

    const verifiedBuyer = await buyerAuth.requireBuyer(
      new Headers({ cookie: cookieHeader }),
    );
    expect(verifiedBuyer.buyer.emailVerified).toBe(true);

    // Both case-insensitive guest orders are now linked; unrelated guest order stays untouched!
    const ordersAfterVerification = await orders.listOrdersForBuyer(
      verifiedBuyer.buyer.id,
    );
    expect(ordersAfterVerification.map((o) => o.orderCode).sort()).toEqual(
      [guestOrder1.orderCode, guestOrder2.orderCode].sort(),
    );

    const unrelatedDb = await db.prisma.order.findUniqueOrThrow({
      where: { id: otherGuestOrder.id },
    });
    expect(unrelatedDb.userId).toBeNull();

    // 5. Signed-in Buyer checks out a 3rd Order -> automatically linked to their account
    clock.advanceByMs(60_000);
    const signedInOrder = await orders.createWebsiteGuestOrder(
      {
        email: verifiedBuyer.buyer.email,
        items: [
          {
            profileCardId: card.id,
            gameServer: "Asia",
            buyerIgn: "SignedInIgn3",
          },
        ],
      },
      { buyerUserId: verifiedBuyer.buyer.id },
    );

    const allMyOrders = await orders.listOrdersForBuyer(verifiedBuyer.buyer.id);
    expect(allMyOrders).toHaveLength(3);
    expect(allMyOrders[0]!.orderCode).toBe(signedInOrder.orderCode);

    // 6. Sign out revokes database-backed session
    const signOutRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-out`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify({}),
      }),
    );
    expect(signOutRes.status).toBe(200);
    expect(await db.prisma.session.count()).toBe(0);
    await expect(
      buyerAuth.requireBuyer(new Headers({ cookie: cookieHeader })),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });

    // 7. Sign back in via POST /api/auth/sign-in/email -> new DB session & all 3 orders accessible
    const signInRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "herobuyer@example.com",
          password: "BuyerPassword123!",
        }),
      }),
    );
    expect(signInRes.status).toBe(200);
    const nextCookieHeader = extractCookieHeader(signInRes);
    expect(nextCookieHeader).not.toBe("");
    expect(await db.prisma.session.count()).toBe(1);

    const reauthenticated = await buyerAuth.requireBuyer(
      new Headers({ cookie: nextCookieHeader }),
    );
    expect(reauthenticated.buyer.id).toBe(verifiedBuyer.buyer.id);
    expect(reauthenticated.buyer.emailVerified).toBe(true);
    expect(
      await orders.listOrdersForBuyer(reauthenticated.buyer.id),
    ).toHaveLength(3);
  });
});
