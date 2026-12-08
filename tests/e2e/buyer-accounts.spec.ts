import { createEmailVerificationToken } from "better-auth/api";
import sharp from "sharp";
import { expect, test } from "@playwright/test";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 44, g: 38, b: 96, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Buyer Accounts & Verified-Email Guest-to-User Conversion E2E", () => {
  test("unverified Buyer cannot see prior guest Orders; verifying email merges guest Orders automatically; signed-in checkout links new Orders; Seller backoffice stays forbidden", async ({
    page,
  }) => {
    const sellerEmail = process.env["SELLER_BOOTSTRAP_EMAIL"];
    const sellerPassword = process.env["SELLER_BOOTSTRAP_PASSWORD"];
    const authSecret = process.env["BETTER_AUTH_SECRET"];
    expect(sellerEmail).toBeTruthy();
    expect(sellerPassword).toBeTruthy();
    expect(authSecret).toBeTruthy();

    const suffix = Date.now().toString().slice(-6);
    const cardTitle = `BuyerAcct Card ${suffix}`;
    const cardSlug = `buyeracct-card-${suffix}`;
    const asiaHolder = `BuyerAcctHolder${suffix}`;
    const buyerEmail = `buyer-e2e-${suffix}@example.com`;
    const buyerPassword = "BuyerPassword123!";

    // 1. Seller seeds Profile Card + 2 Asia copies, then signs out
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(sellerEmail!);
    await page.getByLabel(/Password/i).fill(sellerPassword!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("15");
    await page.getByTestId("card-price-vnd-input").fill("250000");
    await page.getByTestId("card-image-input").setInputFiles({
      name: "buyer-acct.png",
      mimeType: "image/png",
      buffer: await makePng(),
    });
    await page.getByTestId("card-submit-btn").click();
    await expect(page.getByTestId(`seller-card-${cardSlug}`)).toBeVisible({
      timeout: 15_000,
    });

    await page.getByTestId("seller-tab-inventory").click();
    await page.getByTestId("holder-server-select").selectOption("Asia");
    await page.getByTestId("holder-ign-input").fill(asiaHolder);
    await page.getByTestId("add-holder-btn").click();
    await expect(page.getByTestId(`holder-row-${asiaHolder}`)).toBeVisible();

    await page
      .getByTestId("instance-card-select")
      .selectOption({ label: cardTitle });
    await page
      .getByTestId("instance-holder-select")
      .selectOption({ label: `[Asia] ${asiaHolder}` });
    await page.getByTestId("instance-gifts-input").fill("2");
    await page.getByTestId("save-instance-btn").click();
    await expect(
      page.getByTestId(`instance-row-${cardSlug}-${asiaHolder}`),
    ).toBeVisible();

    await page.getByRole("button", { name: /Sign Out/i }).click();
    await expect(page).toHaveURL(/\/seller\/login$/);

    // 2. Unauthenticated Guest checks out Order #1
    await page.goto(`/cards/${cardSlug}`);
    await page.getByTestId("detail-server-asia").click();
    await page.getByTestId("add-to-cart-btn").click();
    await page.getByTestId("go-to-cart-link").click();
    await expect(page).toHaveURL(/\/cart$/);

    await page.getByTestId("checkout-email-input").fill(buyerEmail);
    await page.getByTestId("checkout-ign-0").fill(`GuestIgn${suffix}`);
    await page.getByTestId("checkout-submit-btn").click();
    await expect(page).toHaveURL(/\/orders\/[a-f0-9]+$/, { timeout: 15_000 });
    const guestOrderCode = (
      await page.getByTestId("vietqr-memo").textContent()
    )!.trim();

    // 3. Visitor registers a Buyer account with that same email (unverified)
    await page.goto("/account/register");
    await page.getByTestId("buyer-name-input").fill("E2E Buyer");
    await page.getByTestId("buyer-email-input").fill(buyerEmail);
    await page.getByTestId("buyer-password-input").fill(buyerPassword);
    await page.getByTestId("buyer-auth-submit-btn").click();

    await expect(page).toHaveURL(/\/account\/orders$/, { timeout: 15_000 });
    await expect(page.getByTestId("buyer-account-email")).toHaveText(
      buyerEmail,
    );
    await expect(page.getByTestId("buyer-email-verified-badge")).toContainText(
      /Unverified/i,
    );
    await expect(page.getByTestId("buyer-unverified-banner")).toBeVisible();

    // HIJACKING PREVENTION: prior guest Order #1 MUST NOT be visible while unverified!
    await expect(page.getByTestId("buyer-orders-empty")).toBeVisible();
    await expect(
      page.getByTestId(`buyer-order-card-${guestOrderCode}`),
    ).toHaveCount(0);

    // Buyer can NEVER gain Seller privileges
    const sellerSessionRes = await page.request.get("/api/seller/session");
    expect(sellerSessionRes.status()).toBe(403);

    // 4. Verify email via Better Auth /api/auth/verify-email -> automatically merges guest Order #1!
    const verificationToken = await createEmailVerificationToken(
      authSecret!,
      buyerEmail,
    );
    await page.goto(
      `/api/auth/verify-email?token=${encodeURIComponent(verificationToken)}&callbackURL=${encodeURIComponent("/account/orders")}`,
    );
    await expect(page).toHaveURL(/\/account\/orders$/, { timeout: 15_000 });
    await expect(page.getByTestId("buyer-email-verified-badge")).toContainText(
      /Verified/i,
    );
    await expect(
      page.getByTestId(`buyer-order-card-${guestOrderCode}`),
    ).toBeVisible();

    // 5. Signed-in Buyer checks out Order #2 -> email is pre-filled & Order #2 links automatically
    await page.goto(`/cards/${cardSlug}`);
    await page.getByTestId("detail-server-asia").click();
    await page.getByTestId("add-to-cart-btn").click();
    await page.getByTestId("go-to-cart-link").click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByTestId("checkout-signed-in-banner")).toBeVisible();
    await expect(page.getByTestId("checkout-email-input")).toHaveValue(
      buyerEmail,
    );

    await page.getByTestId("checkout-ign-0").fill(`SignedInIgn${suffix}`);
    await page.getByTestId("checkout-submit-btn").click();
    await expect(page).toHaveURL(/\/orders\/[a-f0-9]+$/, { timeout: 15_000 });
    const signedInOrderCode = (
      await page.getByTestId("vietqr-memo").textContent()
    )!.trim();

    // Both converted Order #1 and newly placed Order #2 appear in "My Orders" and /api/buyer/orders
    const buyerOrdersRes = await page.request.get("/api/buyer/orders");
    expect(buyerOrdersRes.status()).toBe(200);
    const buyerOrdersJson = (await buyerOrdersRes.json()) as {
      orders: Array<{ orderCode: string }>;
    };
    expect(buyerOrdersJson.orders.map((o) => o.orderCode).sort()).toEqual(
      [guestOrderCode, signedInOrderCode].sort(),
    );

    await page.goto("/account/orders");
    await expect(
      page.getByTestId(`buyer-order-card-${guestOrderCode}`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`buyer-order-card-${signedInOrderCode}`),
    ).toBeVisible();

    // 6. Sign Out revokes session, blocks /account/orders, and Buyer can sign back in on /account/login
    await page.getByTestId("buyer-signout-btn").click();
    await expect(page).toHaveURL(/\/account\/login$/);

    await page.goto("/account/orders");
    await expect(page).toHaveURL(/\/account\/login$/);

    await page.getByTestId("buyer-email-input").fill(buyerEmail);
    await page.getByTestId("buyer-password-input").fill(buyerPassword);
    await page.getByTestId("buyer-auth-submit-btn").click();
    await expect(page).toHaveURL(/\/account\/orders$/, { timeout: 15_000 });
    await expect(
      page.getByTestId(`buyer-order-card-${guestOrderCode}`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`buyer-order-card-${signedInOrderCode}`),
    ).toBeVisible();
  });
});
