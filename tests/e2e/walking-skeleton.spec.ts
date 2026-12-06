import { expect, test } from "@playwright/test";

test.describe("Walking skeleton: storefront shell & Seller auth", () => {
  test("defaults to English even with Vietnamese Accept-Language, toggles EN/VI, and shows Discord contact link", async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale: "vi-VN" });
    const page = await context.newPage();

    await page.goto("/");

    await expect(
      page.getByRole("heading", {
        name: /Curated Epic Seven Profile Cards/i,
      }),
    ).toBeVisible();
    await expect(page.getByTestId("discord-contact-link")).toBeVisible();

    await page.getByTestId("locale-switch-vi").click();
    await expect(page).toHaveURL(/\/vi$/);
    await expect(
      page.getByRole("heading", {
        name: /Profile Card Epic Seven làm sẵn/i,
      }),
    ).toBeVisible();

    await page.getByTestId("locale-switch-en").click();
    await expect(
      page.getByRole("heading", {
        name: /Curated Epic Seven Profile Cards/i,
      }),
    ).toBeVisible();

    await context.close();
  });

  test("blocks unauthenticated Seller backoffice access, redirects authenticated Seller from login, and supports sign-in & sign-out", async ({
    page,
  }) => {
    const email = process.env["SELLER_BOOTSTRAP_EMAIL"];
    const password = process.env["SELLER_BOOTSTRAP_PASSWORD"];

    expect(email, "SELLER_BOOTSTRAP_EMAIL must be set for E2E").toBeTruthy();
    expect(
      password,
      "SELLER_BOOTSTRAP_PASSWORD must be set for E2E",
    ).toBeTruthy();

    await page.goto("/seller");
    await expect(page).toHaveURL(/\/seller\/login$/);

    const apiResponse = await page.request.get("/api/seller/session");
    expect(apiResponse.status()).toBe(401);

    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();

    await expect(page).toHaveURL(/\/seller$/);
    await expect(page.getByTestId("seller-email")).toHaveText(email!);
    await expect(page.getByTestId("seller-role")).toHaveText("SELLER");

    await page.goto("/seller/login");
    await expect(page).toHaveURL(/\/seller$/);

    await page.getByRole("button", { name: /Sign Out/i }).click();
    await expect(page).toHaveURL(/\/seller\/login$/);
  });
});
