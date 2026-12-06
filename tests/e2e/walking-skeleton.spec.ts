import { expect, test } from "@playwright/test";

test.describe("Walking skeleton: storefront shell & Seller auth", () => {
  test("defaults to English, toggles EN/VI, and shows Discord contact link", async ({
    page,
  }) => {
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
  });

  test("blocks unauthenticated Seller backoffice access and allows bootstrapped Seller sign-in & sign-out", async ({
    page,
  }) => {
    const email = process.env["SELLER_BOOTSTRAP_EMAIL"];
    const password = process.env["SELLER_BOOTSTRAP_PASSWORD"];

    await page.goto("/seller");
    await expect(page).toHaveURL(/\/seller\/login$/);

    const apiResponse = await page.request.get("/api/seller/session");
    expect(apiResponse.status()).toBe(401);

    test.skip(
      !email || !password,
      "Set SELLER_BOOTSTRAP_EMAIL and SELLER_BOOTSTRAP_PASSWORD to exercise live Seller sign-in.",
    );

    await page.getByLabel(/Seller Email/i).fill(email!);
    await page.getByLabel(/Password/i).fill(password!);
    await page.getByRole("button", { name: /Sign In/i }).click();

    await expect(page).toHaveURL(/\/seller$/);
    await expect(page.getByTestId("seller-email")).toHaveText(email!);
    await expect(page.getByTestId("seller-role")).toHaveText("SELLER");

    await page.getByRole("button", { name: /Sign Out/i }).click();
    await expect(page).toHaveURL(/\/seller\/login$/);
  });
});
