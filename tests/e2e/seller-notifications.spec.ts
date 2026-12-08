import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { computeVietQrWebhookSignature } from "../../src/modules/payments/payment.schemas";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 28, g: 58, b: 84, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Dual-Channel Seller Notifications & Notification Center E2E", () => {
  test("Seller receives unread notifications for Order Paid, Buyer IGN edit, and Payment Review, jumps directly to Orders, and marks single & all read", async ({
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
    const cardTitle = `Notify Card ${suffix}`;
    const cardSlug = `notify-card-${suffix}`;
    const asiaHolder = `NotifyHolder${suffix}`;

    // 1. Seller signs in, marks any pre-existing notifications read for clean unread delta, and seeds 2 Asia copies
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    await page.request.post("/api/seller/notifications/mark-all-read");

    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("15");
    await page.getByTestId("card-price-vnd-input").fill("250000");
    await page.getByTestId("card-image-input").setInputFiles({
      name: "notify.png",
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

    // 2. Guest Order 1: Checkout -> Paid via VietQR -> Buyer edits IGN
    const guestPage = await page.context().newPage();
    await guestPage.goto(`/cards/${cardSlug}`);
    await guestPage.getByTestId("detail-server-asia").click();
    await guestPage.getByTestId("add-to-cart-btn").click();
    await guestPage.getByTestId("go-to-cart-link").click();
    await expect(guestPage).toHaveURL(/\/cart$/);

    await guestPage
      .getByTestId("checkout-email-input")
      .fill(`notify1-${suffix}@example.com`);
    await guestPage.getByTestId("checkout-ign-0").fill(`OrigIgn${suffix}`);
    await guestPage.getByTestId("checkout-submit-btn").click();
    await expect(guestPage).toHaveURL(/\/orders\/[a-f0-9]+$/, {
      timeout: 15_000,
    });

    const paidOrderCode = (
      await guestPage.getByTestId("vietqr-memo").textContent()
    )!.trim();

    const paidPayload = JSON.stringify({
      transactionId: `TX-NOTIFY-PAID-${suffix}`,
      amountVnd: 250000,
      transferContent: paidOrderCode,
      transactionDate: new Date().toISOString(),
    });
    const paidRes = await request.post("/api/webhooks/vietqr", {
      headers: {
        "content-type": "application/json",
        "x-vietqr-signature": computeVietQrWebhookSignature(
          paidPayload,
          webhookSecret!,
        ),
      },
      data: paidPayload,
    });
    expect(paidRes.ok()).toBe(true);

    // Reload order tracking page and edit Buyer IGN
    await guestPage.reload();
    await guestPage.locator('[data-testid^="edit-ign-btn-"]').first().click();
    await guestPage
      .locator('[data-testid^="edit-ign-input-"]')
      .first()
      .fill(`EditedIgn${suffix}`);
    await guestPage.locator('[data-testid^="save-ign-btn-"]').first().click();
    await expect(
      guestPage.locator('[data-testid^="item-buyer-ign-"]').first(),
    ).toHaveText(`EditedIgn${suffix}`);

    // 3. Guest Order 2: Checkout -> Underpaid VietQR -> Payment Review
    await guestPage.goto(`/cards/${cardSlug}`);
    await guestPage.getByTestId("detail-server-asia").click();
    await guestPage.getByTestId("add-to-cart-btn").click();
    await guestPage.getByTestId("go-to-cart-link").click();
    await expect(guestPage).toHaveURL(/\/cart$/);

    await guestPage
      .getByTestId("checkout-email-input")
      .fill(`notify2-${suffix}@example.com`);
    await guestPage.getByTestId("checkout-ign-0").fill(`ReviewIgn${suffix}`);
    await guestPage.getByTestId("checkout-submit-btn").click();
    await expect(guestPage).toHaveURL(/\/orders\/[a-f0-9]+$/, {
      timeout: 15_000,
    });

    const reviewOrderCode = (
      await guestPage.getByTestId("vietqr-memo").textContent()
    )!.trim();

    const reviewPayload = JSON.stringify({
      transactionId: `TX-NOTIFY-REV-${suffix}`,
      amountVnd: 100000,
      transferContent: reviewOrderCode,
      transactionDate: new Date().toISOString(),
    });
    const reviewRes = await request.post("/api/webhooks/vietqr", {
      headers: {
        "content-type": "application/json",
        "x-vietqr-signature": computeVietQrWebhookSignature(
          reviewPayload,
          webhookSecret!,
        ),
      },
      data: reviewPayload,
    });
    expect(reviewRes.ok()).toBe(true);
    await guestPage.close();

    // 4. Seller opens Notifications tab and verifies all 3 unread alerts
    await page.getByTestId("seller-tab-notifications").click();
    await expect(page.getByTestId("seller-notification-center")).toBeVisible();
    await expect(
      page.getByTestId("notification-center-unread-count"),
    ).toContainText("3");

    const paidNotif = page.locator(
      `[data-notification-type="ORDER_PAID"][data-order-code="${paidOrderCode}"]`,
    );
    const ignNotif = page.locator(
      `[data-notification-type="BUYER_IGN_UPDATED"][data-order-code="${paidOrderCode}"]`,
    );
    const reviewNotif = page.locator(
      `[data-notification-type="ORDER_PAYMENT_REVIEW"][data-order-code="${reviewOrderCode}"]`,
    );

    await expect(paidNotif).toBeVisible();
    await expect(ignNotif).toBeVisible();
    await expect(reviewNotif).toBeVisible();

    // 5. Mark single notification read -> unread count drops from 3 to 2
    await paidNotif.locator('[data-testid^="notification-mark-read-"]').click();
    await expect(
      page.getByTestId("notification-center-unread-count"),
    ).toContainText("2");
    await expect(paidNotif).toHaveAttribute("data-is-read", "true");

    // 6. Click "Open Order" on Payment Review notification -> lands on Payment Review tab and renders the newly flagged order
    await reviewNotif
      .locator('[data-testid^="notification-open-order-"]')
      .click();
    await expect(page.getByTestId("seller-tab-paymentReview")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      page.getByTestId(`payment-review-order-${reviewOrderCode}`),
    ).toBeVisible();

    // 7. Return to Notifications and click "Mark All as Read" -> unread drops to 0 and Unread filter shows empty
    await page.getByTestId("seller-tab-notifications").click();
    await page.getByTestId("mark-all-notifications-read-btn").click();
    await expect(
      page.getByTestId("notification-center-unread-count"),
    ).toContainText("0");

    await page.getByTestId("notifications-filter-unread").click();
    await expect(page.getByTestId("notifications-empty")).toBeVisible();
  });
});
