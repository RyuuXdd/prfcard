import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { getE2ESellerCredentials } from "./helpers/e2e-auth";

async function makeOversizedLandscapePngBuffer(): Promise<Buffer> {
  return sharp({
    create: {
      width: 900,
      height: 500,
      channels: 4,
      background: { r: 35, g: 20, b: 85, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test.describe("Showcase v2 Catalog, Sequential Codes, Modal Editing, Refill & Request Refill E2E", () => {
  test("Seller creates auto-coded XDD card via modal with inline + tags & server/holder, tests In-Stock/Out-of-Stock + Request Refill + Refill modal + non-destructive re-crop from original, and hard-deletes cleanly", async ({
    page,
    browser,
  }) => {
    const { email, password } = getE2ESellerCredentials();
    expect(email).toBeTruthy();
    expect(password).toBeTruthy();

    const suffix = Date.now().toString().slice(-6);
    const keepTag = `KeepTag${suffix}`;
    const discardTag = `DiscardTag${suffix}`;
    const keepTagSlug = `keeptag${suffix}`;
    const discardTagSlug = `discardtag${suffix}`;
    const holderIgn = `E2EAsia${suffix}`;
    const uniqueNote = `Handcrafted E2E Note ${suffix}`;

    // 1. Owner signs in directly at /seller/login
    await page.goto("/seller/login");
    await page.getByLabel(/Owner Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/, { timeout: 15_000 });

    // 2. Open Create Profile Card modal (no title input — sequential XDD-xxx code)
    await page.getByTestId("open-create-card-btn").click();
    await expect(page.getByTestId("seller-card-form-dialog")).toBeVisible();

    const rawPng = await makeOversizedLandscapePngBuffer();
    await page.getByTestId("card-price-usd-input").fill("18");
    await page.getByTestId("card-price-vnd-input").fill("320000");
    await page.getByTestId("card-description-input").fill(uniqueNote);

    // Inline + Tag creator:
    // - empty input keeps + New tag disabled
    // - non-empty input lets clicking + New tag commit directly without pressing Enter and stay ready for next tag
    // - duplicate warns & skips; Enter commits & closes; x inside pill discards
    await page.getByTestId("inline-tag-add-btn").click();
    await expect(page.getByTestId("inline-tag-add-btn")).toBeDisabled();
    await page.getByTestId("inline-tag-input").fill("   ");
    await expect(page.getByTestId("inline-tag-add-btn")).toBeDisabled();

    await page.getByTestId("inline-tag-input").fill(keepTag);
    await expect(page.getByTestId("inline-tag-add-btn")).toBeEnabled();
    await page.getByTestId("inline-tag-add-btn").click();
    await expect(
      page.getByTestId(`pending-inline-tag-${keepTagSlug}`),
    ).toBeVisible();
    await expect(page.getByTestId("inline-tag-input")).toBeVisible();
    await expect(page.getByTestId("inline-tag-input")).toHaveValue("");
    await expect(page.getByTestId("inline-tag-add-btn")).toBeDisabled();

    await page.getByTestId("inline-tag-input").fill(keepTag);
    await page.getByTestId("inline-tag-add-btn").click();
    await expect(page.getByTestId("inline-tag-duplicate-notice")).toBeVisible();

    await page.getByTestId("inline-tag-input").fill(discardTag);
    await page.getByTestId("inline-tag-input").press("Enter");
    await expect(
      page.getByTestId(`pending-inline-tag-${discardTagSlug}`),
    ).toBeVisible();
    await expect(page.getByTestId("inline-tag-input")).toHaveCount(0);
    await expect(page.getByTestId("inline-tag-add-btn")).toBeEnabled();

    await page.getByTestId(`remove-inline-tag-${discardTagSlug}`).click();
    await expect(
      page.getByTestId(`pending-inline-tag-${discardTagSlug}`),
    ).toHaveCount(0);

    // Toggle Asia server ON (default stock 3) & enter new Holder IGN
    await page.getByTestId("card-server-toggle-asia").click();
    await expect(page.getByTestId("alloc-stock-input-asia-0")).toHaveValue("3");
    await page
      .getByTestId("alloc-holder-select-asia-0")
      .selectOption("__new__");
    await page.getByTestId("alloc-holder-ign-asia-0").fill(holderIgn);

    // Upload oversized 900x500 landscape image and crop to 1821:2685 portrait in ImageCropDialog
    await page.getByTestId("card-image-input").setInputFiles({
      name: "oversized-landscape.png",
      mimeType: "image/png",
      buffer: rawPng,
    });
    await page.getByTestId("open-crop-preview-btn").click();
    await expect(page.getByTestId("image-crop-dialog")).toBeVisible();
    await expect(page.getByTestId("crop-dimensions-hint")).toContainText(
      "900×500",
    );
    await page.getByTestId("crop-zoom-slider").fill("1.2");
    await page.getByTestId("apply-crop-btn").click();
    await expect(page.getByTestId("image-crop-dialog")).toHaveCount(0);

    await page.getByTestId("card-submit-btn").click();

    await expect(page.getByTestId("seller-card-form-dialog")).toHaveCount(0, {
      timeout: 15_000,
    });

    // Find our newly created XDD-xxx card via seller search by unique note
    await page.getByTestId("seller-search-input").fill(uniqueNote);
    const createdCardEl = page.locator('[data-testid^="seller-card-xdd-"]').first();
    await expect(createdCardEl).toBeVisible();
    const cardTestId = await createdCardEl.getAttribute("data-testid");
    const cardSlug = cardTestId!.replace("seller-card-", "");
    const cardCode = cardSlug.toUpperCase();
    expect(cardCode).toMatch(/^XDD-\d{3,}$/);

    // Verify discarded tag was NEVER persisted in Tags tab
    await page.getByTestId("seller-tab-tags").click();
    await expect(page.getByTestId(`tag-row-${keepTagSlug}`)).toBeVisible();
    await expect(page.getByTestId(`tag-row-${discardTagSlug}`)).toHaveCount(0);

    // 3. Public homepage: appears in In-Stock section, dual prices, watermarked detail image
    await page.goto(`/?q=${encodeURIComponent(cardCode)}`, {
      waitUntil: "networkidle",
    });
    const main = page.getByRole("main");
    await expect(main.getByTestId("catalog-instock-section")).toBeVisible();
    const gridCard = main.getByTestId(`catalog-card-${cardSlug}`);
    await expect(gridCard).toBeVisible();
    await expect(gridCard.getByTestId("price-usd")).toHaveText("$18");
    await expect(gridCard.getByTestId("price-vnd")).toHaveText("320,000 VND");

    // Open detail page -> in-stock CTA is Contact Owner on Discord, impersonation warning lists @ryuuxdd, delivery guide includes UID & donation, watermarked image serves cleanly
    await gridCard.click();
    await expect(page).toHaveURL(new RegExp(`/cards/${cardSlug}$`));
    await expect(
      main.getByTestId("detail-discord-contact-link"),
    ).toContainText(/Contact Owner on Discord/i);
    await expect(
      main.getByTestId("detail-impersonation-warning"),
    ).toContainText("@ryuuxdd");
    await expect(main.getByTestId("detail-delivery-guide")).toContainText(
      /UID/i,
    );
    await expect(main.getByTestId("detail-delivery-guide")).toContainText(
      /donation/i,
    );
    const imgSrc = await main
      .getByTestId("detail-preview-image")
      .getAttribute("src");
    expect(imgSrc).toMatch(/^\/api\/media\/cards\/.+\.webp$/);
    const mediaRes = await page.request.get(imgSrc!);
    expect(mediaRes.status()).toBe(200);
    expect(mediaRes.headers()["content-type"]).toBe("image/webp");
    const croppedMeta = await sharp(await mediaRes.body()).metadata();
    expect(croppedMeta.width).toBeTruthy();
    expect(croppedMeta.height).toBeTruthy();
    expect(croppedMeta.height!).toBeGreaterThan(croppedMeta.width!);
    expect(croppedMeta.width! / croppedMeta.height!).toBeCloseTo(
      1821 / 2685,
      1,
    );

    // Verify private original endpoint requires Owner auth and /api/media/originals/* is blocked (404)
    const sellerCardsRes = await page.request.get("/api/seller/cards");
    expect(sellerCardsRes.status()).toBe(200);
    const sellerCardsJson = (await sellerCardsRes.json()) as {
      cards: Array<{ slug: string; id: string; originalImageUrl?: string | null }>;
    };
    const createdCardMeta = sellerCardsJson.cards.find(
      (c) => c.slug === cardSlug,
    );
    expect(createdCardMeta?.originalImageUrl).toBeTruthy();

    const anonContext = await browser.newContext();
    const unauthOrigRes = await anonContext.request.get(
      createdCardMeta!.originalImageUrl!,
    );
    expect(unauthOrigRes.status()).toBe(401);
    const publicOrigProbe = await anonContext.request.get(
      "/api/media/originals/does-not-expose.webp",
    );
    expect(publicOrigProbe.status()).toBe(404);
    await anonContext.close();

    // 4. Seller edits card: re-cropping MUST load the untouched 900x500 original (not the cropped preview!), and sets stock to 0
    await page.goto("/seller", { waitUntil: "networkidle" });
    await main.getByTestId(`edit-card-${cardSlug}`).click();
    await expect(page.getByTestId("seller-card-form-dialog")).toBeVisible();
    await page.getByTestId("open-crop-preview-btn").click();
    await expect(page.getByTestId("image-crop-dialog")).toBeVisible();
    await expect(page.getByTestId("crop-dimensions-hint")).toContainText(
      "900×500",
    );
    await page.getByTestId("crop-zoom-slider").fill("1.6");
    await page.getByTestId("apply-crop-btn").click();
    await expect(page.getByTestId("image-crop-dialog")).toHaveCount(0);

    await page.getByTestId("alloc-stock-input-asia-0").fill("0");
    await page.getByTestId("card-submit-btn").click();
    await expect(page.getByTestId("seller-card-form-dialog")).toHaveCount(0);

    await page.goto(`/?q=${encodeURIComponent(cardCode)}`, {
      waitUntil: "networkidle",
    });
    await expect(main.getByTestId("catalog-outofstock-section")).toBeVisible();
    await expect(
      main.getByTestId(`out-of-stock-overlay-${cardSlug}`),
    ).toBeVisible();

    await page.goto(`/cards/${cardSlug}`, { waitUntil: "networkidle" });
    await expect(
      main.getByTestId("detail-discord-contact-link"),
    ).toContainText(/Request Refill/i);
    await expect(
      main.getByTestId("detail-impersonation-warning"),
    ).toContainText("@ryuuxdd");
    const recroppedImgSrc = await main
      .getByTestId("detail-preview-image")
      .getAttribute("src");
    expect(recroppedImgSrc).not.toBe(imgSrc);

    // 5. Seller clicks Refill (3) -> opening crop again STILL loads the untouched 900x500 original!
    await page.goto("/seller", { waitUntil: "networkidle" });
    await main.getByTestId(`refill-card-${cardSlug}`).click();
    await expect(page.getByTestId("seller-card-form-dialog")).toBeVisible();
    await page.getByTestId("open-crop-preview-btn").click();
    await expect(page.getByTestId("image-crop-dialog")).toBeVisible();
    await expect(page.getByTestId("crop-dimensions-hint")).toContainText(
      "900×500",
    );
    await page.getByTestId("crop-cancel-btn").click();
    await expect(page.getByTestId("image-crop-dialog")).toHaveCount(0);

    await expect(page.getByTestId("alloc-stock-input-asia-0")).toHaveValue("3");
    await page.getByTestId("card-price-usd-input").fill("20");
    await page.getByTestId("card-submit-btn").click();
    await expect(page.getByTestId("seller-card-form-dialog")).toHaveCount(0);
    await expect(
      main
        .getByTestId("seller-instock-section")
        .getByTestId(`seller-card-${cardSlug}`),
    ).toBeVisible();

    // 6. Cleanup via Permanent Hard Delete + delete test tag (keeps dev DB spotless!)
    await main.getByTestId(`delete-card-${cardSlug}`).click();
    await expect(page.getByTestId("delete-card-confirm-dialog")).toBeVisible();
    await page.getByTestId("confirm-delete-card-btn").click();
    await expect(page.getByTestId(`seller-card-${cardSlug}`)).toHaveCount(0);

    // Orphan holder created with card was automatically removed
    await page.getByTestId("seller-tab-holders").click();
    await expect(page.getByTestId(`holder-row-${holderIgn}`)).toHaveCount(0);

    // Clean up test tag
    await page.getByTestId("seller-tab-tags").click();
    await page
      .getByTestId(`tag-row-${keepTagSlug}`)
      .getByRole("button", { name: /Delete/i })
      .click();
    await expect(page.getByTestId(`tag-row-${keepTagSlug}`)).toHaveCount(0);
  });
});
