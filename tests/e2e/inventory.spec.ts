import sharp from "sharp";
import { expect, test } from "@playwright/test";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 22, g: 38, b: 82, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Inventory: Holder Accounts, Card Instances, Refills & Server Stock E2E", () => {
  test("Seller manages multi-holder instances and Refills; Buyer sees live Server Stock badges, filters by server, and selects only stocked servers", async ({
    page,
  }) => {
    const email = process.env["SELLER_BOOTSTRAP_EMAIL"];
    const password = process.env["SELLER_BOOTSTRAP_PASSWORD"];
    expect(email).toBeTruthy();
    expect(password).toBeTruthy();

    const suffix = Date.now().toString().slice(-6);
    const cardTitle = `Briar Witch ${suffix}`;
    const cardSlug = `briar-witch-${suffix}`;
    const tag = `Dark${suffix}`;
    const tagSlug = `dark${suffix}`;
    const asiaHolder1 = `AsiaHolderOne${suffix}`;
    const asiaHolder2 = `AsiaHolderTwo${suffix}`;
    const foundryHolder = `FoundryHolder${suffix}`;

    // 1. Seller signs in
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    // 2. Upload Profile Card
    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("16");
    await page.getByTestId("card-price-vnd-input").fill("280000");
    await page.getByTestId("card-inline-tags-input").fill(tag);
    await page.getByTestId("card-image-input").setInputFiles({
      name: "briar.png",
      mimeType: "image/png",
      buffer: await makePng(),
    });
    await page.getByTestId("card-submit-btn").click();
    await expect(page.getByTestId(`seller-card-${cardSlug}`)).toBeVisible({
      timeout: 15_000,
    });

    // 3. Create 2 Holder Accounts on Asia and 1 on Foundry
    await page.getByTestId("seller-tab-inventory").click();

    await page.getByTestId("holder-server-select").selectOption("Asia");
    await page.getByTestId("holder-ign-input").fill(asiaHolder1);
    await page.getByTestId("add-holder-btn").click();
    await expect(page.getByTestId(`holder-row-${asiaHolder1}`)).toBeVisible();

    await page.getByTestId("holder-server-select").selectOption("Asia");
    await page.getByTestId("holder-ign-input").fill(asiaHolder2);
    await page.getByTestId("add-holder-btn").click();
    await expect(page.getByTestId(`holder-row-${asiaHolder2}`)).toBeVisible();

    await page.getByTestId("holder-server-select").selectOption("Foundry");
    await page.getByTestId("holder-ign-input").fill(foundryHolder);
    await page.getByTestId("add-holder-btn").click();
    await expect(page.getByTestId(`holder-row-${foundryHolder}`)).toBeVisible();

    // Edit Holder Account IGN inline and verify tab-switch persistence (no stale SSR reset)
    const renamedAsiaHolder2 = `${asiaHolder2}Ed`;
    const holderRow2 = page.getByTestId(`holder-row-${asiaHolder2}`);
    await holderRow2.getByRole("button", { name: /Edit/i }).click();
    await holderRow2.getByLabel(/Holder In-Game Name/i).fill(renamedAsiaHolder2);
    await holderRow2.getByRole("button", { name: /Save/i }).click();
    await expect(
      page.getByTestId(`holder-row-${renamedAsiaHolder2}`),
    ).toBeVisible();

    await page.getByTestId("seller-tab-cards").click();
    await page.getByTestId("seller-tab-inventory").click();
    await expect(
      page.getByTestId(`holder-row-${renamedAsiaHolder2}`),
    ).toBeVisible();

    // Verify 0-3 cap rejection via Seller API (remainingGifts = 4 -> 400)
    const capRes = await page.request.post("/api/seller/card-instances", {
      data: {
        profileCardId: "invalid-check",
        holderAccountId: "invalid-check",
        remainingGifts: 4,
      },
    });
    expect(capRes.status()).toBe(400);

    // 4. Bind Card Instances: Asia#1 = 2, Asia#2 = 3 (total Asia = 5), Foundry = 1
    await page
      .getByTestId("instance-card-select")
      .selectOption({ label: cardTitle });
    await page
      .getByTestId("instance-holder-select")
      .selectOption({ label: `[Asia] ${asiaHolder1}` });
    await page.getByTestId("instance-gifts-input").fill("2");
    await page.getByTestId("save-instance-btn").click();
    await expect(
      page.getByTestId(`instance-row-${cardSlug}-${asiaHolder1}`),
    ).toBeVisible();

    await page
      .getByTestId("instance-holder-select")
      .selectOption({ label: `[Asia] ${renamedAsiaHolder2}` });
    await page.getByTestId("instance-gifts-input").fill("3");
    await page.getByTestId("save-instance-btn").click();
    await expect(
      page.getByTestId(`instance-row-${cardSlug}-${renamedAsiaHolder2}`),
    ).toBeVisible();

    await page
      .getByTestId("instance-holder-select")
      .selectOption({ label: `[Foundry] ${foundryHolder}` });
    await page.getByTestId("instance-gifts-input").fill("1");
    await page.getByTestId("save-instance-btn").click();
    await expect(
      page.getByTestId(`instance-row-${cardSlug}-${foundryHolder}`),
    ).toBeVisible();

    // 5. Buyer sees server badges directly on multi-card grid (Asia=5, Foundry=1) and ZERO Holder IGNs leaked
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const gridCard = page.getByTestId(`catalog-card-${cardSlug}`);
    await expect(gridCard).toBeVisible();
    await expect(
      page.getByTestId(`card-server-badge-${cardSlug}-asia`),
    ).toHaveText("Asia (5)");
    await expect(
      page.getByTestId(`card-server-badge-${cardSlug}-foundry`),
    ).toHaveText("Foundry (1)");

    const pageHtml = await page.content();
    expect(pageHtml).not.toContain(asiaHolder1);
    expect(pageHtml).not.toContain(asiaHolder2);
    expect(pageHtml).not.toContain(foundryHolder);

    // Filter by Game Server dropdown (Foundry + Tag shows card; Global hides card)
    await page.getByTestId("catalog-server-select").selectOption("Foundry");
    await expect(page).toHaveURL(/server=Foundry/);
    await page.getByTestId("catalog-tag-select").selectOption(tagSlug);
    await expect(page.getByTestId(`catalog-card-${cardSlug}`)).toBeVisible();

    await page.getByTestId("catalog-server-select").selectOption("Global");
    await expect(page).toHaveURL(/server=Global/);
    await expect(page.getByTestId(`catalog-card-${cardSlug}`)).toHaveCount(0);

    // Search bar server query ("Foundry") finds card whose title does not contain "Foundry"
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByTestId("catalog-search-input").fill("Foundry");
    await page.getByTestId("catalog-search-btn").click();
    await expect(page.getByTestId(`catalog-card-${cardSlug}`)).toBeVisible();

    // 6. Open detail page: all 6 servers shown, only Asia & Foundry enabled
    await page.goto(`/cards/${cardSlug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("detail-server-asia")).toBeEnabled();
    await expect(page.getByTestId("detail-server-foundry")).toBeEnabled();
    await expect(page.getByTestId("detail-server-global")).toBeDisabled();
    await expect(page.getByTestId("detail-server-japan")).toBeDisabled();
    await expect(page.getByTestId("detail-server-europe")).toBeDisabled();
    await expect(page.getByTestId("detail-server-korea")).toBeDisabled();

    await page.getByTestId("detail-server-foundry").click();
    await expect(page.getByTestId("selected-server-indicator")).toContainText(
      "Foundry",
    );

    const detailHtml = await page.content();
    expect(detailHtml).not.toContain(asiaHolder1);
    expect(detailHtml).not.toContain(foundryHolder);

    // 7. Seller sets Asia#1 to 0, then Refills back to 3 (Asia = 6), and archives Foundry holder (Foundry = 0)
    await page.goto("/seller");
    await page.getByTestId("seller-tab-inventory").click();

    await page.getByTestId(`instance-stock-input-${asiaHolder1}`).fill("0");
    await page.getByTestId(`instance-update-btn-${asiaHolder1}`).click();
    await page.getByTestId(`instance-refill-btn-${asiaHolder1}`).click();
    await expect(
      page.getByTestId(`instance-stock-input-${asiaHolder1}`),
    ).toHaveValue("3");

    await page.getByTestId(`archive-holder-${foundryHolder}`).click();
    await expect(
      page.getByTestId(`archive-holder-${foundryHolder}`),
    ).toHaveCount(0);

    // Verify live storefront reflects Asia=6 and Foundry disabled
    await page.goto(`/cards/${cardSlug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("detail-server-asia")).toContainText("6");
    await expect(page.getByTestId("detail-server-foundry")).toBeDisabled();

    // Cleanup: archive card so storefront stays tidy
    await page.goto("/seller");
    await page.getByTestId(`archive-card-${cardSlug}`).click();
    await expect(page.getByTestId(`archive-card-${cardSlug}`)).toHaveCount(0);
  });
});
