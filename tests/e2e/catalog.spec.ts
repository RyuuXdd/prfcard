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

test.describe("Catalog, Watermarking & Tag Filtering E2E", () => {
  test("Seller uploads Profile Card with inline Tags, Buyer browses dual prices in EN/VI, filters by Tag, and Seller archives it", async ({
    page,
  }) => {
    const email = process.env["SELLER_BOOTSTRAP_EMAIL"];
    const password = process.env["SELLER_BOOTSTRAP_PASSWORD"];
    expect(email).toBeTruthy();
    expect(password).toBeTruthy();

    const suffix = Date.now().toString().slice(-6);
    const cardTitle = `Luna Cyber ${suffix}`;
    const inlineTag = `Dragon${suffix}`;
    const cardSlug = `luna-cyber-${suffix}`;
    const tagSlug = `dragon${suffix}`;

    // 1. Seller signs in
    await page.goto("/seller/login");
    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    // 2. Seller uploads Profile Card with PNG preview + inline Tag
    const rawPng = await makeSamplePngBuffer();
    await page.getByTestId("card-title-input").fill(cardTitle);
    await page.getByTestId("card-price-usd-input").fill("18");
    await page.getByTestId("card-price-vnd-input").fill("320000");
    await page
      .getByTestId("card-description-input")
      .fill("Exclusive pre-made Epic Seven card.");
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

    // 3. Buyer browses storefront (EN default) and verifies watermarked image + dual prices without ≈
    await page.goto("/");
    const gridCard = page.getByTestId(`catalog-card-${cardSlug}`);
    await expect(gridCard).toBeVisible();
    await expect(gridCard.getByTestId("price-usd")).toHaveText("$18");
    await expect(gridCard.getByTestId("price-vnd")).toHaveText("320,000 VND");
    expect(await gridCard.textContent()).not.toContain("≈");

    // Switch to VI and verify identical dual prices
    await page.getByTestId("locale-switch-vi").click();
    await expect(page).toHaveURL(/\/vi/);
    const viCard = page.getByTestId(`catalog-card-${cardSlug}`);
    await expect(viCard.getByTestId("price-usd")).toHaveText("$18");
    await expect(viCard.getByTestId("price-vnd")).toHaveText("320,000 VND");
    expect(await viCard.textContent()).not.toContain("≈");

    // Filter by inline Tag
    await page.getByTestId(`tag-filter-${tagSlug}`).click();
    await expect(page).toHaveURL(new RegExp(`tag=${tagSlug}`));
    await expect(page.getByTestId(`catalog-card-${cardSlug}`)).toBeVisible();

    // Open detail page and verify served watermarked image is WebP & differs from original PNG
    await page.getByTestId(`catalog-card-${cardSlug}`).click();
    await expect(page).toHaveURL(new RegExp(`/cards/${cardSlug}$`));
    const imgSrc = await page
      .getByTestId("detail-preview-image")
      .getAttribute("src");
    expect(imgSrc).toMatch(/^\/api\/media\/cards\/.+\.webp$/);

    const mediaRes = await page.request.get(imgSrc!);
    expect(mediaRes.status()).toBe(200);
    expect(mediaRes.headers()["content-type"]).toBe("image/webp");
    const servedBytes = Buffer.from(await mediaRes.body());
    expect(servedBytes.equals(rawPng)).toBe(false);

    // 4. Seller soft-deletes (archives) the Profile Card
    await page.goto("/seller");
    await page.getByTestId(`archive-card-${cardSlug}`).click();
    await expect(
      page.getByTestId(`archive-card-${cardSlug}`),
    ).toHaveCount(0);

    // 5. Archived card disappears from public storefront and detail returns 404
    await page.goto("/");
    await expect(page.getByTestId(`catalog-card-${cardSlug}`)).toHaveCount(0);
    const archivedDetailRes = await page.request.get(
      `/api/catalog/cards/${cardSlug}`,
    );
    expect(archivedDetailRes.status()).toBe(404);
  });
});
