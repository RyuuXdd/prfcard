import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { getE2ESellerCredentials } from "./helpers/e2e-auth";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 364,
      height: 537,
      channels: 4,
      background: { r: 22, g: 38, b: 82, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Holders Tab, Multi-Holder Card Allocations, Server+Stock Filters & Cascade Cleanup E2E", () => {
  test("blocks standalone holder creation, binds multiple holders on card create, inspects Holders detail dialog, filters public Server+Out-of-Stock, and cleans up holders on hard delete", async ({
    page,
  }) => {
    const { email, password } = getE2ESellerCredentials();
    expect(email).toBeTruthy();
    expect(password).toBeTruthy();

    const suffix = Date.now().toString().slice(-6);
    const asiaHolder1 = `AsiaHolderOne${suffix}`;
    const asiaHolder2 = `AsiaHolderTwo${suffix}`;
    const foundryHolder = `FoundryHolder${suffix}`;
    const uniqueNote = `MultiHolder Note ${suffix}`;

    // 1. Owner signs in
    await page.goto("/seller/login");
    await page.getByLabel(/Owner Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    // Standalone POST /api/seller/holder-accounts is not allowed (405)
    const standaloneHolderRes = await page.request.post(
      "/api/seller/holder-accounts",
      {
        data: { gameServer: "Asia", inGameName: "ShouldFail" },
      },
    );
    expect(standaloneHolderRes.status()).toBe(405);

    // 2. Create Profile Card with 2 Asia holders (2 + 3 = 5) and 1 Foundry holder (1)
    await page.getByTestId("open-create-card-btn").click();
    await expect(page.getByTestId("seller-card-form-dialog")).toBeVisible();
    await page.getByTestId("card-price-usd-input").fill("16");
    await page.getByTestId("card-price-vnd-input").fill("280000");
    await page.getByTestId("card-description-input").fill(uniqueNote);

    await page.getByTestId("card-server-toggle-asia").click();
    await page.getByTestId("alloc-stock-input-asia-0").fill("2");
    await page.getByTestId("alloc-holder-select-asia-0").selectOption("__new__");
    await page.getByTestId("alloc-holder-ign-asia-0").fill(asiaHolder1);

    await page.getByTestId("alloc-add-holder-asia").click();
    await page.getByTestId("alloc-stock-input-asia-1").fill("3");
    await page.getByTestId("alloc-holder-select-asia-1").selectOption("__new__");
    await page.getByTestId("alloc-holder-ign-asia-1").fill(asiaHolder2);

    await page.getByTestId("card-server-toggle-foundry").click();
    await page.getByTestId("alloc-stock-input-foundry-0").fill("1");
    await page
      .getByTestId("alloc-holder-select-foundry-0")
      .selectOption("__new__");
    await page.getByTestId("alloc-holder-ign-foundry-0").fill(foundryHolder);

    await page.getByTestId("card-image-input").setInputFiles({
      name: "multi.png",
      mimeType: "image/png",
      buffer: await makePng(),
    });
    await page.getByTestId("card-submit-btn").click();
    await expect(page.getByTestId("seller-card-form-dialog")).toHaveCount(0, {
      timeout: 15_000,
    });

    await page.getByTestId("seller-search-input").fill(uniqueNote);
    const sellerCardEl = page.locator('[data-testid^="seller-card-xdd-"]').first();
    await expect(sellerCardEl).toBeVisible();
    const cardSlug = (await sellerCardEl.getAttribute("data-testid"))!.replace(
      "seller-card-",
      "",
    );

    // 3. Holders tab displays created Holders, In-Stock status, and View Cards detail dialog
    await page.getByTestId("seller-tab-holders").click();
    await expect(page.getByTestId(`holder-row-${asiaHolder1}`)).toBeVisible();
    await expect(page.getByTestId(`holder-status-${asiaHolder1}`)).toHaveText(
      /In Stock/i,
    );
    await page.getByTestId(`view-holder-cards-${asiaHolder1}`).click();
    await expect(page.getByTestId("holder-cards-detail-dialog")).toBeVisible();
    await expect(
      page.getByTestId(`holder-detail-card-${cardSlug}`),
    ).toBeVisible();

    // 4. Public homepage shows aggregated stock Asia (5), Foundry (1) & ZERO Holder IGN leaked
    await page.goto("/", { waitUntil: "networkidle" });
    const main = page.getByRole("main");
    await expect(
      main.getByTestId(`card-server-badge-${cardSlug}-asia`),
    ).toHaveText("Asia (5)");
    await expect(
      main.getByTestId(`card-server-badge-${cardSlug}-foundry`),
    ).toHaveText("Foundry (1)");

    const pageHtml = await page.content();
    expect(pageHtml).not.toContain(asiaHolder1);
    expect(pageHtml).not.toContain(asiaHolder2);
    expect(pageHtml).not.toContain(foundryHolder);

    // Filter by Server = Global + Stock = Out of Stock -> shows card (since Global = 0)
    await main.getByTestId("catalog-server-select").selectOption("Global");
    await expect(page).toHaveURL(/server=Global/);
    await expect(main.getByTestId(`catalog-card-${cardSlug}`)).toHaveCount(0);

    await main.getByTestId("catalog-stock-select").selectOption("out_of_stock");
    await expect(page).toHaveURL(/stock=out_of_stock/);
    await expect(main.getByTestId(`catalog-card-${cardSlug}`)).toBeVisible();

    // 5. Hard Delete card removes all 3 exclusive holders automatically
    await page.goto("/seller", { waitUntil: "networkidle" });
    await main.getByTestId(`delete-card-${cardSlug}`).click();
    await page.getByTestId("confirm-delete-card-btn").click();
    await expect(main.getByTestId(`seller-card-${cardSlug}`)).toHaveCount(0);

    await main.getByTestId("seller-tab-holders").click();
    await expect(main.getByTestId(`holder-row-${asiaHolder1}`)).toHaveCount(0);
    await expect(main.getByTestId(`holder-row-${asiaHolder2}`)).toHaveCount(0);
    await expect(main.getByTestId(`holder-row-${foundryHolder}`)).toHaveCount(0);
  });
});
