import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { computeVietQrWebhookSignature } from "../../src/modules/payments/payment.schemas";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 42, g: 30, b: 92, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Guest Order Tracking, Post-Payment Holder Account Reveal & Self-Service Buyer IGN Editing E2E", () => {
  test("Guest looks up order via Email+Code, sees Holder IGN hidden before payment and revealed after Paid, edits Buyer IGN, and Seller sees change history", async ({
    page,
    request,
  }) => {
    const email = process.env["SELLER_BOOTSTRAP_EMAIL"];
    const password = process.env["SELLER_BOOTSTRAP_PASSWORD"];
    const webhookSecret = process.env["VIETQR_WEBHOOK_SECRET"];
    expect(email).toBeTruthy();
    expect(password).toBeTruthy();
    expect(webhookSecret).toBeTruthy();

    const suffix = Date.now().toString().slice(-6);
    const cardTitle = `Track Card ${suffix}`;
    const cardSlug = `track-card-${suffix}`;
    const asiaHolder = `PrivateTrackHolder${suffix}`;
    const guestEmail = `trackguest${suffix}@example.com`;

    // 1. Seller sets up card + Asia Holder Account with 1 copy
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("15");
    await page.getByTestId("card-price-vnd-input").fill("250000");
    await page.getByTestId("card-image-input").setInputFiles({
      name: "track.png",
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
    await page.getByTestId("instance-gifts-input").fill("1");
    await page.getByTestId("save-instance-btn").click();
    await expect(
      page.getByTestId(`instance-row-${cardSlug}-${asiaHolder}`),
    ).toBeVisible();

    await page.getByRole("button", { name: /Sign Out/i }).click();
    await expect(page).toHaveURL(/\/seller\/login$/);

    // 2. Guest checks out 1 Asia copy
    await page.goto(`/cards/${cardSlug}`);
    await page.getByTestId("detail-server-asia").click();
    await page.getByTestId("add-to-cart-btn").click();
    await page.getByTestId("go-to-cart-link").click();

    await expect(page).toHaveURL(/\/cart$/);
    await page.getByTestId("checkout-email-input").fill(guestEmail);
    await page.getByTestId("checkout-ign-0").fill("TrackOldIGN");
    await page.getByTestId("checkout-submit-btn").click();

    await expect(page).toHaveURL(/\/orders\/[a-f0-9]+$/, { timeout: 15_000 });
    const orderCode = (await page.getByTestId("vietqr-memo").textContent())!.trim();

    // Pre-payment: Holder Account IGN MUST be hidden
    expect(await page.content()).not.toContain(asiaHolder);
    await expect(page.getByTestId("holder-reveal-card")).toHaveCount(0);

    // 3. Guest looks up the order via /orders (Email + Order Code)
    await page.goto("/orders");
    await page.getByTestId("lookup-email-input").fill("wrong@example.com");
    await page.getByTestId("lookup-code-input").fill(orderCode);
    await page.getByTestId("lookup-submit-btn").click();
    await expect(page.getByTestId("lookup-error")).toBeVisible();

    await page.getByTestId("lookup-email-input").fill(guestEmail);
    await page.getByTestId("lookup-submit-btn").click();
    await expect(page).toHaveURL(/\/orders\/[a-f0-9]+$/, { timeout: 15_000 });
    await expect(page.getByTestId("order-code")).toContainText(orderCode);

    // 4. Signed VietQR webhook marks Order Paid -> Holder Account IGN revealed immediately!
    const payload = JSON.stringify({
      transactionId: `FT-TRACK-E2E-${suffix}`,
      amountVnd: 250000,
      transferContent: orderCode,
      transactionDate: new Date().toISOString(),
    });
    const sig = computeVietQrWebhookSignature(payload, webhookSecret!);
    const webhookRes = await request.post("/api/webhooks/vietqr", {
      headers: {
        "Content-Type": "application/json",
        "x-vietqr-signature": sig,
      },
      data: payload,
    });
    expect(webhookRes.status()).toBe(200);

    await page.reload();
    await expect(page.getByTestId("order-status-badge")).toHaveText(/Paid/i);
    await expect(page.getByTestId("holder-reveal-card")).toBeVisible();
    await expect(
      page.getByTestId(`revealed-holder-${asiaHolder}`),
    ).toBeVisible();

    // 5. Guest self-edits Buyer IGN from TrackOldIGN -> TrackNewIGN
    await page.locator('[data-testid^="edit-ign-btn-"]').first().click();
    await page
      .locator('[data-testid^="edit-ign-input-"]')
      .first()
      .fill("TrackNewIGN");
    await page.locator('[data-testid^="save-ign-btn-"]').first().click();

    await expect(
      page.locator('[data-testid^="item-buyer-ign-"]').first(),
    ).toHaveText("TrackNewIGN");
    await expect(
      page.locator('[data-testid^="item-ign-history-"]').first(),
    ).toContainText("TrackOldIGN → TrackNewIGN");
    await expect(page.getByTestId("order-events-timeline")).toContainText(
      "TrackOldIGN",
    );

    // 6. Seller inspects Orders tab and sees the immutable Buyer IGN change history
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    await page.getByTestId("seller-tab-orders").click();
    const sellerOrderCard = page.getByTestId(`seller-order-${orderCode}`);
    await expect(sellerOrderCard).toBeVisible();
    await expect(sellerOrderCard).toContainText("TrackNewIGN");
    await expect(sellerOrderCard).toContainText("TrackOldIGN → TrackNewIGN");
  });
});
