import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { computeVietQrWebhookSignature } from "../../src/modules/payments/payment.schemas";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 30, g: 64, b: 60, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Seller Per-Item Fulfillment & Full/Partial Refunds (Refund Record) E2E", () => {
  test("Seller marks item 1 Friend Request Sent -> Gifted and partially refunds item 2 with Refund Record, rolling up Partially Refunded and restoring stock", async ({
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
    const cardTitle = `Fulfill Card ${suffix}`;
    const cardSlug = `fulfill-card-${suffix}`;
    const asiaHolder = `PrivateFulfillAsia${suffix}`;
    const refundRef = `VCB-REF-${suffix}`;

    // 1. Seller sets up card + 2 Asia copies
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("15");
    await page.getByTestId("card-price-vnd-input").fill("250000");
    await page.getByTestId("card-image-input").setInputFiles({
      name: "fulfill.png",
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

    // 2. Guest checks out 2 copies on Asia and pays via signed VietQR webhook
    await page.goto(`/cards/${cardSlug}`);
    await page.getByTestId("detail-server-asia").click();
    await page.getByTestId("detail-qty-inc").click();
    await page.getByTestId("add-to-cart-btn").click();
    await page.getByTestId("go-to-cart-link").click();

    await expect(page).toHaveURL(/\/cart$/);
    await page.getByTestId("checkout-email-input").fill("fulfillguest@example.com");
    await page.getByTestId("checkout-ign-0").fill("FulfillCopyOne");
    await page.getByTestId("checkout-ign-1").fill("FulfillCopyTwo");
    await page.getByTestId("checkout-submit-btn").click();

    await expect(page).toHaveURL(/\/orders\/[a-f0-9]+$/, { timeout: 15_000 });
    const orderUrl = page.url();
    const orderCode = (await page.getByTestId("vietqr-memo").textContent())!.trim();

    const payload = JSON.stringify({
      transactionId: `FT-FULFILL-E2E-${suffix}`,
      amountVnd: 500000,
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

    // 3. Seller signs in and fulfills Item 1 (Friend Request Sent -> Gifted) and partially refunds Item 2
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    await page.getByTestId("seller-tab-orders").click();
    const orderCard = page.getByTestId(`seller-order-${orderCode}`);
    await expect(orderCard).toBeVisible();

    const items = orderCard.locator('[data-testid^="seller-order-item-"]');
    const item1 = items.nth(0);
    const item2 = items.nth(1);

    await item1.locator('[data-testid^="friend-req-btn-"]').click();
    await expect(
      item1.locator('[data-testid^="seller-item-status-"]'),
    ).toHaveText(/Friend Request Sent/i);

    await item1.locator('[data-testid^="mark-gifted-btn-"]').click();
    await expect(
      item1.locator('[data-testid^="seller-item-status-"]'),
    ).toHaveText(/Gifted/i);
    await expect(
      page.getByTestId(`seller-order-status-${orderCode}`),
    ).toHaveText(/Partially Fulfilled/i);

    // Partially refund item 2 with immutable Refund Record
    await item2.locator('[data-testid^="refund-item-btn-"]').click();
    await item2
      .locator('[data-testid^="refund-ref-input-"]')
      .fill(refundRef);
    await item2
      .locator('[data-testid^="refund-reason-input-"]')
      .fill("Cancelled second copy before gift");
    await item2.locator('[data-testid^="confirm-refund-btn-"]').click();

    await expect(
      page.getByTestId(`seller-order-status-${orderCode}`),
    ).toHaveText(/Partially Refunded/i);
    await expect(
      page.getByTestId(`seller-refund-records-${orderCode}`),
    ).toContainText(refundRef);
    await expect(
      page.getByTestId(`seller-refund-records-${orderCode}`),
    ).toContainText("Stock restored (+1)");

    // 4. Buyer tracking page shows Partially Refunded, Refund Record, and live Asia stock restored to 1
    await page.goto(orderUrl);
    await expect(page.getByTestId("order-status-badge")).toHaveText(
      /Partially Refunded/i,
    );
    await expect(page.getByTestId("order-refund-records")).toContainText(
      refundRef,
    );

    await page.goto(`/cards/${cardSlug}`);
    await expect(page.getByTestId("detail-server-asia")).toBeEnabled();
    await expect(page.getByTestId("detail-server-asia")).toContainText("1");
  });
});
