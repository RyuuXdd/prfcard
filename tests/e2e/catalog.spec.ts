import sharp from "sharp";
import { expect, test } from "@playwright/test";

async function makeSamplePngBuffer(): Promise<Buffer> {
  return sharp({
    create: {
      width: 640,
      height: 360,
      channels: 4,
      background: { r: 35, g: 20, b: 85, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Showcase Catalog, Watermarking, Dropdown Filtering & Discord CTA E2E", () => {
  test("Seller manages Tags & Profile Cards (create, edit, archive, restore) and visitor searches, filters via dropdowns, sorts, and views Discord CTAs in EN/VI", async ({
    page,
  }) => {
    const email = process.env["SELLER_BOOTSTRAP_EMAIL"];
    const password = process.env["SELLER_BOOTSTRAP_PASSWORD"];
    expect(email).toBeTruthy();
    expect(password).toBeTruthy();

    const suffix = Date.now().toString().slice(-6);
    const globalTagInitial = `GlobalTag${suffix}`;
    const globalTagRenamed = `RenamedTag${suffix}`;
    const cardTitle = `Luna Cyber ${suffix}`;
    const updatedCardTitle = `Luna Cyber DX ${suffix}`;
    const inlineTag = `Dragon${suffix}`;
    const cardSlug = `luna-cyber-${suffix}`;
    const updatedCardSlug = `luna-cyber-dx-${suffix}`;
    const tagSlug = `dragon${suffix}`;

    // 1. Seller signs in
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    // 2. Global Tag CRUD (create -> rename -> delete)
    await page.getByTestId("seller-tab-tags").click();
    await page.getByTestId("new-tag-input").fill(globalTagInitial);
    await page.getByTestId("add-tag-btn").click();
    await expect(
      page.getByText(globalTagInitial, { exact: true }),
    ).toBeVisible();

    const globalTagSlug = `globaltag${suffix}`;
    const renamedTagSlug = `renamedtag${suffix}`;
    const tagRow = page.getByTestId(`tag-row-${globalTagSlug}`);
    await tagRow.getByRole("button", { name: /Edit/i }).click();
    await tagRow.getByRole("textbox").fill(globalTagRenamed);
    await tagRow.getByRole("button", { name: /Save/i }).click();
    await expect(
      page.getByText(globalTagRenamed, { exact: true }),
    ).toBeVisible();

    const renamedRow = page.getByTestId(`tag-row-${renamedTagSlug}`);
    await renamedRow.getByRole("button", { name: /Delete/i }).click();
    await expect(
      page.getByText(globalTagRenamed, { exact: true }),
    ).toHaveCount(0);

    // 3. Seller uploads Profile Card with PNG preview + inline Tag
    await page.getByTestId("seller-tab-cards").click();
    const rawPng = await makeSamplePngBuffer();
    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("18");
    await page.getByTestId("card-price-vnd-input").fill("320000");
    await page
      .getByTestId("card-description-input")
      .fill("Exclusive pre-made Profile Card.");
    await page.getByTestId("card-inline-tags-input").fill(inlineTag);
    await page.getByTestId("card-image-input").setInputFiles({
      name: "preview.png",
      mimeType: "image/png",
      buffer: rawPng,
    });
    await page.getByTestId("card-submit-btn").click();

    await expect(page.getByTestId(`seller-card-${cardSlug}`)).toBeVisible({
      timeout: 15_000,
    });

    // 4. Seller edits Profile Card title and prices
    await page
      .getByTestId(`seller-card-${cardSlug}`)
      .getByRole("button", { name: /Edit/i })
      .click();
    await page.getByTestId("card-title-input").fill(updatedCardTitle);
    await page.getByTestId("card-price-usd-input").fill("20");
    await page.getByTestId("card-price-vnd-input").fill("350000");
    await page.getByTestId("card-submit-btn").click();

    await expect(
      page.getByTestId(`seller-card-${updatedCardSlug}`),
    ).toBeVisible({ timeout: 15_000 });

    // 5. Visitor browses showcase (EN default), verifies updated dual prices without ≈
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const gridCard = page.getByTestId(`catalog-card-${updatedCardSlug}`);
    await expect(gridCard).toBeVisible();
    await expect(gridCard.getByTestId("price-usd")).toHaveText("$20");
    await expect(gridCard.getByTestId("price-vnd")).toHaveText("350,000 VND");
    expect(await gridCard.textContent()).not.toContain("≈");

    // Search by keyword
    await page.getByTestId("catalog-search-input").fill(updatedCardTitle);
    await page.getByTestId("catalog-search-btn").click();
    await expect(page).toHaveURL(/q=/);
    await expect(
      page.getByTestId(`catalog-card-${updatedCardSlug}`),
    ).toBeVisible();

    // Switch to VI and verify identical dual prices
    await page.getByTestId("locale-switch-vi").click();
    await expect(page).toHaveURL(/\/vi/);
    const viCard = page.getByTestId(`catalog-card-${updatedCardSlug}`);
    await expect(viCard.getByTestId("price-usd")).toHaveText("$20");
    await expect(viCard.getByTestId("price-vnd")).toHaveText("350,000 VND");
    expect(await viCard.textContent()).not.toContain("≈");

    // Filter by inline Tag & sort via dropdowns
    await page.getByTestId("catalog-tag-select").selectOption(tagSlug);
    await expect(page).toHaveURL(new RegExp(`tag=${tagSlug}`));
    await expect(
      page.getByTestId(`catalog-card-${updatedCardSlug}`),
    ).toBeVisible();

    await page.getByTestId("catalog-sort-select").selectOption("price_desc");
    await expect(page).toHaveURL(/sort=price_desc/);

    // Open detail page and verify dual prices, Discord CTAs, Copy button & watermarked WebP image
    await page.getByTestId(`catalog-card-${updatedCardSlug}`).click();
    await expect(page).toHaveURL(new RegExp(`/cards/${updatedCardSlug}$`));
    await expect(page.getByTestId("price-usd")).toHaveText("$20");
    await expect(page.getByTestId("price-vnd")).toHaveText("350,000 VND");
    expect(await page.locator("main").textContent()).not.toContain("≈");

    await expect(page.getByTestId("copy-card-details-btn")).toBeVisible();
    await expect(page.getByTestId("detail-discord-contact-link")).toHaveAttribute(
      "href",
      "https://discord.com/users/664009119006720020",
    );
    await expect(page.getByTestId("detail-discord-gallery-link")).toHaveAttribute(
      "href",
      "https://discord.gg/gBqkQa8VV",
    );

    const imgSrc = await page
      .getByTestId("detail-preview-image")
      .getAttribute("src");
    expect(imgSrc).toMatch(/^\/api\/media\/cards\/.+\.webp$/);

    const mediaRes = await page.request.get(imgSrc!);
    expect(mediaRes.status()).toBe(200);
    expect(mediaRes.headers()["content-type"]).toBe("image/webp");
    const servedBytes = Buffer.from(await mediaRes.body());
    expect(servedBytes.equals(rawPng)).toBe(false);

    // 6. Seller soft-deletes (archives), restores, and archives the Profile Card
    await page.goto("/seller");
    await page.getByTestId(`archive-card-${updatedCardSlug}`).click();
    await expect(
      page.getByTestId(`restore-card-${updatedCardSlug}`),
    ).toBeVisible();

    await page.getByTestId(`restore-card-${updatedCardSlug}`).click();
    await expect(
      page.getByTestId(`archive-card-${updatedCardSlug}`),
    ).toBeVisible();

    await page.getByTestId(`archive-card-${updatedCardSlug}`).click();
    await expect(
      page.getByTestId(`archive-card-${updatedCardSlug}`),
    ).toHaveCount(0);

    // 7. Archived card disappears from public showcase and detail returns 404
    await page.goto("/");
    await expect(
      page.getByTestId(`catalog-card-${updatedCardSlug}`),
    ).toHaveCount(0);
    const archivedDetailRes = await page.request.get(
      `/api/catalog/cards/${updatedCardSlug}`,
    );
    expect(archivedDetailRes.status()).toBe(404);
  });
});
