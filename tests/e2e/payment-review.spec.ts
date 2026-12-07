import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { computeVietQrWebhookSignature } from "../../src/modules/payments/payment.schemas";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 22, g: 52, b: 84, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("VietQR Webhook Verification & Seller Payment Review E2E", () => {
  test("Invalid webhook returns 401; signed amount-mismatch webhook routes Order to Payment Review and Seller approves it to Paid", async ({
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
    const cardTitle = `Review Card ${suffix}`;
    const cardSlug = `review-card-${suffix}`;
    const asiaHolder = `PrivateReviewAsia${suffix}`;

    // 1. Seller sets up card + 1 copy on Asia
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("15");
    await page.getByTestId("card-price-vnd-input").fill("250000");
    await page.getByTestId("card-image-input").setInputFiles({
      name: "review.png",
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
    await page.getByTestId("checkout-email-input").fill("reviewguest@example.com");
    await page.getByTestId("checkout-ign-0").fill("ReviewBuyerIGN");
    await page.getByTestId("checkout-submit-btn").click();

    await expect(page).toHaveURL(/\/orders\/[a-f0-9]+$/, { timeout: 15_000 });
    const orderUrl = page.url();
    const orderCode = (await page.getByTestId("vietqr-memo").textContent())!.trim();

    // 3. Unsigned webhook is rejected with 401
    const payload = JSON.stringify({
      transactionId: `FT-E2E-${suffix}`,
      amountVnd: 200000, // underpaid by 50,000 VND -> Payment Review
      transferContent: `MBVCB ${orderCode}`,
      transactionDate: new Date().toISOString(),
    });
    const unauthRes = await request.post("/api/webhooks/vietqr", {
      headers: { "Content-Type": "application/json" },
      data: payload,
    });
    expect(unauthRes.status()).toBe(401);

    // 4. Signed webhook routes Order to Payment Review
    const sig = computeVietQrWebhookSignature(payload, webhookSecret!);
    const signedRes = await request.post("/api/webhooks/vietqr", {
      headers: {
        "Content-Type": "application/json",
        "x-vietqr-signature": sig,
      },
      data: payload,
    });
    expect(signedRes.status()).toBe(200);
    const webhookJson = (await signedRes.json()) as {
      outcome: string;
      reviewReason: string;
    };
    expect(webhookJson.outcome).toBe("PAYMENT_REVIEW");
    expect(webhookJson.reviewReason).toBe("AMOUNT_MISMATCH");

    // 5. Buyer tracking page shows Payment Review and STILL hides Holder Account IGN
    await page.reload();
    await expect(page.getByTestId("order-status-badge")).toHaveText(
      /Payment Review/i,
    );
    await expect(page.getByTestId("payment-review-notice")).toBeVisible();
    const htmlDuringReview = await page.content();
    expect(htmlDuringReview).not.toContain(asiaHolder);

    // 6. Seller opens Payment Review tab, sees discrepancy, and approves to Paid
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    await page.getByTestId("seller-tab-paymentReview").click();
    await expect(
      page.getByTestId(`payment-review-order-${orderCode}`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`payment-review-discrepancy-${orderCode}`),
    ).toContainText("-50,000 VND");

    await page
      .getByTestId(`payment-review-notes-${orderCode}`)
      .fill("Accepted remaining cash in Discord");
    await page.getByTestId(`approve-review-btn-${orderCode}`).click();

    await expect(
      page.getByTestId(`resolved-review-order-${orderCode}`),
    ).toBeVisible({ timeout: 15_000 });

    // 7. Order is now Paid and live Server Stock on Asia dropped to 0
    await page.goto(orderUrl);
    await expect(page.getByTestId("order-status-badge")).toHaveText(/Paid/i);
    await expect(page.getByTestId("paid-order-notice")).toBeVisible();

    await page.goto(`/cards/${cardSlug}`);
    await expect(page.getByTestId("detail-server-asia")).toBeDisabled();
  });
});
