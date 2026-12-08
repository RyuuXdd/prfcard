import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { formatCurrencyAmount } from "../../src/modules/catalog/catalog.schemas";
import { computeVietQrWebhookSignature } from "../../src/modules/payments/payment.schemas";
import type { SerializedRevenueReport } from "../../src/modules/reporting/revenue.serializer";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 24, g: 52, b: 86, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Multi-Currency, Multi-Channel Revenue Reporting E2E", () => {
  test("Seller views separated USD (DISCORD) and VND (WEBSITE) revenue totals, filters by Sales Channel, and sees validation error on inverted date range", async ({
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
    const cardTitle = `Revenue Card ${suffix}`;
    const cardSlug = `revenue-card-${suffix}`;
    const asiaHolder = `RevAsiaHolder${suffix}`;

    // 1. Seller signs in & snapshots baseline revenue totals
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    const baselineRes = await page.request.get("/api/seller/revenue");
    expect(baselineRes.ok()).toBe(true);
    const baselineJson = (await baselineRes.json()) as {
      report: SerializedRevenueReport;
    };
    const baselineUsdGross =
      baselineJson.report.byCurrency.find((r) => r.currency === "USD")
        ?.grossAmount ?? 0;
    const baselineUsdNet =
      baselineJson.report.byCurrency.find((r) => r.currency === "USD")
        ?.netAmount ?? 0;
    const baselineVndGross =
      baselineJson.report.byCurrency.find((r) => r.currency === "VND")
        ?.grossAmount ?? 0;
    const baselineVndNet =
      baselineJson.report.byCurrency.find((r) => r.currency === "VND")
        ?.netAmount ?? 0;

    // 2. Seller creates Profile Card (250,000 VND / $15) + Asia Holder Account with 2 copies
    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("15");
    await page.getByTestId("card-price-vnd-input").fill("250000");
    await page.getByTestId("card-image-input").setInputFiles({
      name: "revenue.png",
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

    // 3. Seller creates a DISCORD Manual Order ($14.50 = 1450 cents USD) and confirms Paid
    await page.getByTestId("seller-tab-orders").click();
    await page.getByTestId("manual-channel-select").selectOption("DISCORD");
    await page.getByTestId("manual-buyer-name-input").fill("Rev Discord Buyer");
    await page
      .getByTestId("manual-discord-id-input")
      .fill(`revdisc#${suffix}`);
    await page
      .getByTestId("manual-card-select")
      .selectOption({ label: cardTitle });
    await page.getByTestId("manual-server-select").selectOption("Asia");
    await page.getByTestId("manual-currency-input").fill("USD");
    await page.getByTestId("manual-unit-price-input").fill("14.50");
    await page.getByTestId("manual-payment-method-input").fill("PayPal");
    await page.getByTestId("manual-ign-0").fill(`RevDiscIgn${suffix}`);
    await page.getByTestId("manual-order-submit-btn").click();

    const manualCard = page
      .locator('[data-testid^="seller-order-PRF-"]')
      .filter({ hasText: `revdisc#${suffix}` });
    await expect(manualCard).toBeVisible({ timeout: 15_000 });
    await manualCard
      .locator('[data-testid^="manual-confirm-paid-btn-"]')
      .click();
    await expect(manualCard).toContainText(/Paid/i);

    // 4. Guest places a WEBSITE VietQR order (250,000 VND) in a second page & pays via signed webhook
    const guestPage = await page.context().newPage();
    await guestPage.goto(`/cards/${cardSlug}`);
    await guestPage.getByTestId("detail-server-asia").click();
    await guestPage.getByTestId("add-to-cart-btn").click();
    await guestPage.getByTestId("go-to-cart-link").click();
    await expect(guestPage).toHaveURL(/\/cart$/);

    await guestPage
      .getByTestId("checkout-email-input")
      .fill(`revguest${suffix}@example.com`);
    await guestPage.getByTestId("checkout-ign-0").fill(`RevWebIgn${suffix}`);
    await guestPage.getByTestId("checkout-submit-btn").click();
    await expect(guestPage).toHaveURL(/\/orders\/[a-f0-9]+$/, {
      timeout: 15_000,
    });

    const orderCode = (
      await guestPage.getByTestId("vietqr-memo").textContent()
    )?.trim();
    expect(orderCode).toMatch(/^PRF-/);

    const payload = JSON.stringify({
      transactionId: `TX-REV-E2E-${suffix}`,
      amountVnd: 250000,
      transferContent: `Thanh toan ${orderCode}`,
      transactionDate: new Date().toISOString(),
    });
    const signature = computeVietQrWebhookSignature(payload, webhookSecret!);
    const webhookRes = await request.post("/api/webhooks/vietqr", {
      headers: {
        "content-type": "application/json",
        "x-vietqr-signature": signature,
      },
      data: payload,
    });
    expect(webhookRes.ok()).toBe(true);
    await guestPage.close();

    // 5. Seller opens Revenue tab and refreshes/applies All Channels filter
    await page.getByTestId("seller-tab-revenue").click();
    await expect(page.getByTestId("seller-revenue-dashboard")).toBeVisible();
    await page.getByTestId("revenue-apply-filters-btn").click();

    // Verify USD and VND appear in strictly separate currency cards with exact deltas
    const expectedUsdGross = formatCurrencyAmount(
      baselineUsdGross + 1450,
      "USD",
    );
    const expectedUsdNet = formatCurrencyAmount(baselineUsdNet + 1450, "USD");
    const expectedVndGross = formatCurrencyAmount(
      baselineVndGross + 250000,
      "VND",
    );
    const expectedVndNet = formatCurrencyAmount(
      baselineVndNet + 250000,
      "VND",
    );

    await expect(page.getByTestId("revenue-currency-card-USD")).toBeVisible();
    await expect(page.getByTestId("revenue-currency-card-VND")).toBeVisible();
    await expect(page.getByTestId("revenue-currency-gross-USD")).toHaveText(
      expectedUsdGross,
    );
    await expect(page.getByTestId("revenue-currency-net-USD")).toHaveText(
      expectedUsdNet,
    );
    await expect(page.getByTestId("revenue-currency-gross-VND")).toHaveText(
      expectedVndGross,
    );
    await expect(page.getByTestId("revenue-currency-net-VND")).toHaveText(
      expectedVndNet,
    );

    await expect(
      page.getByTestId("revenue-channel-row-WEBSITE-VND"),
    ).toBeVisible();
    await expect(
      page.getByTestId("revenue-channel-row-DISCORD-USD"),
    ).toBeVisible();

    // 6. Filter by Sales Channel: DISCORD -> WEBSITE/VND disappears, DISCORD/USD stays visible
    await page.getByTestId("revenue-filter-channel").selectOption("DISCORD");
    await page.getByTestId("revenue-apply-filters-btn").click();
    await expect(
      page.getByTestId("revenue-channel-row-DISCORD-USD"),
    ).toBeVisible();
    await expect(
      page.getByTestId("revenue-channel-row-WEBSITE-VND"),
    ).toHaveCount(0);

    // 7. Invalid date range (from > to) displays accessible error alert
    await page.getByTestId("revenue-filter-from").fill("2026-12-31");
    await page.getByTestId("revenue-filter-to").fill("2026-12-01");
    await page.getByTestId("revenue-apply-filters-btn").click();
    await expect(page.getByTestId("revenue-error")).toBeVisible();
  });
});
