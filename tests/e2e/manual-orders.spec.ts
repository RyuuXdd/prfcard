import sharp from "sharp";
import { expect, test } from "@playwright/test";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 72, g: 30, b: 96, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Seller Manual Orders (DISCORD / OTHER) with Reservation Extension & Explicit Paid Confirmation E2E", () => {
  test("Seller creates DISCORD Foundry Manual Order in Pending Payment, reserves live stock, extends TTL, confirms Paid, and completes In-Game Gift", async ({
    page,
  }) => {
    const email = process.env["SELLER_BOOTSTRAP_EMAIL"];
    const password = process.env["SELLER_BOOTSTRAP_PASSWORD"];
    expect(email).toBeTruthy();
    expect(password).toBeTruthy();

    const suffix = Date.now().toString().slice(-6);
    const cardTitle = `Manual Card ${suffix}`;
    const cardSlug = `manual-card-${suffix}`;
    const foundryHolder = `ManualFoundryHolder${suffix}`;

    // 1. Seller creates Profile Card + Foundry Holder Account (1 copy)
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("18");
    await page.getByTestId("card-price-vnd-input").fill("280000");
    await page.getByTestId("card-image-input").setInputFiles({
      name: "manual.png",
      mimeType: "image/png",
      buffer: await makePng(),
    });
    await page.getByTestId("card-submit-btn").click();
    await expect(page.getByTestId(`seller-card-${cardSlug}`)).toBeVisible({
      timeout: 15_000,
    });

    await page.getByTestId("seller-tab-inventory").click();
    await page.getByTestId("holder-server-select").selectOption("Foundry");
    await page.getByTestId("holder-ign-input").fill(foundryHolder);
    await page.getByTestId("add-holder-btn").click();
    await expect(page.getByTestId(`holder-row-${foundryHolder}`)).toBeVisible();

    await page
      .getByTestId("instance-card-select")
      .selectOption({ label: cardTitle });
    await page
      .getByTestId("instance-holder-select")
      .selectOption({ label: `[Foundry] ${foundryHolder}` });
    await page.getByTestId("instance-gifts-input").fill("1");
    await page.getByTestId("save-instance-btn").click();
    await expect(
      page.getByTestId(`instance-row-${cardSlug}-${foundryHolder}`),
    ).toBeVisible();

    // 2. Seller opens Orders tab and creates a DISCORD Manual Order on Foundry at negotiated $14.50
    await page.getByTestId("seller-tab-orders").click();
    await page.getByTestId("manual-channel-select").selectOption("DISCORD");
    await page.getByTestId("manual-buyer-name-input").fill("Discord Buyer");
    await page.getByTestId("manual-discord-id-input").fill(`buyer#${suffix}`);
    await page
      .getByTestId("manual-card-select")
      .selectOption({ label: cardTitle });
    await page.getByTestId("manual-server-select").selectOption("Foundry");
    await page.getByTestId("manual-currency-input").fill("USD");
    await page.getByTestId("manual-unit-price-input").fill("14.50");
    await page.getByTestId("manual-payment-method-input").fill("Wise");
    await page.getByTestId("manual-ign-0").fill(`FoundryBuyer${suffix}`);
    await page
      .getByTestId("manual-notes-input")
      .fill("Agreed $14.50 via Discord DM");
    await page.getByTestId("manual-order-submit-btn").click();

    const manualCard = page
      .locator('[data-testid^="seller-order-PRF-"]')
      .filter({ hasText: `buyer#${suffix}` });
    await expect(manualCard).toBeVisible({ timeout: 15_000 });
    await expect(manualCard).toContainText(/Pending Payment/i);
    await expect(manualCard).toContainText("$14.50");
    await expect(manualCard).toContainText("DISCORD");

    // Extract initial expiry string & extend +30m
    const expiresLocator = manualCard.locator(
      '[data-testid^="manual-expires-at-"]',
    );
    const initialExpiresText = await expiresLocator.textContent();
    await manualCard.locator('[data-testid^="manual-extend-btn-"]').click();
    await expect(expiresLocator).not.toHaveText(initialExpiresText ?? "");

    // Verify public storefront shows Foundry disabled while reserved
    const publicPage = await page.context().newPage();
    await publicPage.goto(`/cards/${cardSlug}`);
    await expect(publicPage.getByTestId("detail-server-foundry")).toBeDisabled();
    await publicPage.close();

    // 3. Seller explicitly confirms Paid -> then marks Gifted -> Completed!
    await manualCard
      .locator('[data-testid^="manual-confirm-paid-btn-"]')
      .click();
    await expect(manualCard).toContainText(/Paid/i);
    await expect(manualCard).toContainText(/Waiting for Gift/i);

    await manualCard.locator('[data-testid^="mark-gifted-btn-"]').click();
    await expect(manualCard).toContainText(/Completed/i);
    await expect(manualCard).toContainText(/Gifted \(final\)/i);
  });
});
