import sharp from "sharp";
import { expect, test } from "@playwright/test";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 44, g: 22, b: 84, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Multi-Card Cart, Guest Checkout & Atomic 15-Minute Stock Reservations E2E", () => {
  test("Buyer checks out multi-copy multi-server cart with N dynamic Buyer IGNs, gets VietQR without Holder IGNs, reserves live stock, and cancels to release stock", async ({
    page,
  }) => {
    const email = process.env["SELLER_BOOTSTRAP_EMAIL"];
    const password = process.env["SELLER_BOOTSTRAP_PASSWORD"];
    expect(email).toBeTruthy();
    expect(password).toBeTruthy();

    const suffix = Date.now().toString().slice(-6);
    const cardTitle = `Checkout Card ${suffix}`;
    const cardSlug = `checkout-card-${suffix}`;
    const asiaHolder = `PrivateCheckoutAsia${suffix}`;
    const foundryHolder = `PrivateCheckoutFoundry${suffix}`;

    // 1. Seller sets up card + Asia (2 copies) + Foundry (1 copy)
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("15");
    await page.getByTestId("card-price-vnd-input").fill("250000");
    await page.getByTestId("card-image-input").setInputFiles({
      name: "checkout.png",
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

    await page.getByTestId("holder-server-select").selectOption("Foundry");
    await page.getByTestId("holder-ign-input").fill(foundryHolder);
    await page.getByTestId("add-holder-btn").click();
    await expect(page.getByTestId(`holder-row-${foundryHolder}`)).toBeVisible();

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

    await page
      .getByTestId("instance-holder-select")
      .selectOption({ label: `[Foundry] ${foundryHolder}` });
    await page.getByTestId("instance-gifts-input").fill("1");
    await page.getByTestId("save-instance-btn").click();
    await expect(
      page.getByTestId(`instance-row-${cardSlug}-${foundryHolder}`),
    ).toBeVisible();

    // Sign out so checkout runs genuinely as an unauthenticated Guest!
    await page.getByRole("button", { name: /Sign Out/i }).click();
    await expect(page).toHaveURL(/\/seller\/login$/);

    // 2. Guest adds 2 copies on Asia + 1 copy on Foundry (total = 3 copies)
    await page.goto(`/cards/${cardSlug}`);
    await page.getByTestId("detail-server-asia").click();
    await page.getByTestId("detail-qty-inc").click();
    await expect(page.getByTestId("detail-qty-value")).toHaveText("2");
    await page.getByTestId("add-to-cart-btn").click();

    await page.getByTestId("detail-server-foundry").click();
    await page.getByTestId("add-to-cart-btn").click();
    await page.getByTestId("go-to-cart-link").click();

    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByTestId("cart-total-vnd")).toHaveText("750,000 VND");

    // 3. Dynamically renders 3 Buyer IGN inputs (0, 1, 2) + 1 Email + Notes
    await expect(page.getByTestId("checkout-ign-0")).toBeVisible();
    await expect(page.getByTestId("checkout-ign-1")).toBeVisible();
    await expect(page.getByTestId("checkout-ign-2")).toBeVisible();

    await page.getByTestId("checkout-email-input").fill("guest@example.com");
    await page.getByTestId("checkout-ign-0").fill("GuestAsiaOne");
    await page.getByTestId("checkout-ign-1").fill("GuestAsiaTwo");
    await page.getByTestId("checkout-ign-2").fill("GuestFoundryOne");
    await page
      .getByTestId("checkout-notes-input")
      .fill("Gift anytime tonight");
    await page.getByTestId("checkout-submit-btn").click();

    // 4. Redirects to /orders/[trackingToken] with VietQR instructions & ZERO Holder IGNs
    await expect(page).toHaveURL(/\/orders\/[a-f0-9]+$/, { timeout: 15_000 });
    await expect(page.getByTestId("order-status-badge")).toHaveText(
      /Pending Payment/i,
    );
    await expect(page.getByTestId("vietqr-payment-card")).toBeVisible();
    await expect(page.getByTestId("vietqr-amount")).toHaveText("750,000 VND");
    await expect(page.getByTestId("order-item-GuestAsiaOne")).toBeVisible();
    await expect(page.getByTestId("order-item-GuestAsiaTwo")).toBeVisible();
    await expect(page.getByTestId("order-item-GuestFoundryOne")).toBeVisible();

    const orderUrl = page.url();
    const orderHtml = await page.content();
    expect(orderHtml).not.toContain(asiaHolder);
    expect(orderHtml).not.toContain(foundryHolder);

    // 5. While reserved, live Server Stock on detail page drops to 0 (both servers disabled)
    await page.goto(`/cards/${cardSlug}`);
    await expect(page.getByTestId("detail-server-asia")).toBeDisabled();
    await expect(page.getByTestId("detail-server-foundry")).toBeDisabled();

    // 6. Guest cancels unpaid Order -> stock releases immediately back to Asia=2, Foundry=1
    await page.goto(orderUrl);
    await page.getByTestId("cancel-order-btn").click();
    await expect(page.getByTestId("order-status-badge")).toHaveText(
      /Cancelled/i,
    );
    await expect(page.getByTestId("vietqr-payment-card")).toHaveCount(0);

    await page.goto(`/cards/${cardSlug}`);
    await expect(page.getByTestId("detail-server-asia")).toBeEnabled();
    await expect(page.getByTestId("detail-server-asia")).toContainText("2");
    await expect(page.getByTestId("detail-server-foundry")).toBeEnabled();
    await expect(page.getByTestId("detail-server-foundry")).toContainText("1");
  });
});
