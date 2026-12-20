import { expect, test } from "@playwright/test";
import {
  generateTotpCodeFromSecret,
  getE2ESellerCredentials,
} from "./helpers/e2e-auth";

test.describe("Walking skeleton: showcase shell & Seller auth", () => {
  test("defaults to English, shows RyuuXdd attribution, hides Seller Backoffice link, toggles EN/VI, and exposes Discord contact + Gallery links", async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale: "vi-VN" });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    const cspErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (
        msg.type() === "error" &&
        /content security policy/i.test(msg.text())
      ) {
        cspErrors.push(msg.text());
      }
    });

    const homeRes = await page.goto("/");
    expect(homeRes).not.toBeNull();
    const headers = homeRes!.headers();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'",
    );
    expect(headers["content-security-policy"]).toContain("base-uri 'self'");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Profile Card Catalog/i,
      }),
    ).toBeVisible();

    await expect(page.getByTestId("handcrafted-attribution")).toContainText(
      "RyuuXdd",
    );
    await expect(
      page.getByRole("link", { name: /Owner Backoffice|Seller Backoffice/i }),
    ).toHaveCount(0);
    await expect(page.getByTestId("footer-copyright")).toContainText("2026");
    await expect(page.getByTestId("footer-copyright")).toContainText(
      "prfcard by RyuuXdd",
    );
    await expect(page.getByTestId("footer-disclaimer")).toContainText(
      /not affiliated with/i,
    );
    await expect(page.getByTestId("footer-disclaimer")).toContainText(
      /respective copyright owners/i,
    );
    await expect(page.getByTestId("header-cart-link")).toHaveCount(0);
    await expect(page.getByTestId("header-track-order-link")).toHaveCount(0);
    await expect(page.getByTestId("header-account-link")).toHaveCount(0);

    const contactLink = page.getByTestId("discord-contact-link");
    const galleryLink = page.getByTestId("discord-gallery-link");
    await expect(page.getByTestId("home-impersonation-warning")).toContainText(
      "@ryuuxdd",
    );
    await expect(page.getByTestId("home-impersonation-warning")).toContainText(
      /impersonator/i,
    );
    await expect(contactLink).toBeVisible();
    await expect(contactLink).toHaveAttribute(
      "href",
      "https://discord.com/users/664009119006720020",
    );
    await expect(contactLink).toHaveAttribute("rel", "noopener noreferrer");
    await expect(galleryLink).toBeVisible();
    await expect(galleryLink).toHaveAttribute(
      "href",
      "https://discord.gg/gBqkQa8VV",
    );
    await expect(galleryLink).toHaveAttribute("rel", "noopener noreferrer");
    await expect(
      page.getByTestId("footer-discord-contact-link"),
    ).toHaveAttribute("href", "https://discord.com/users/664009119006720020");
    await expect(
      page.getByTestId("footer-discord-gallery-link"),
    ).toHaveAttribute("href", "https://discord.gg/gBqkQa8VV");

    const enText = await page.locator("body").innerText();
    expect(enText).not.toMatch(/Epic Seven/i);
    expect(enText).not.toMatch(/PayPal/i);
    expect(enText).not.toMatch(/VietQR/i);
    expect(enText).toContain("Wise, SWIFT Transfer");

    await page.getByTestId("locale-switch-vi").click();
    await expect(page).toHaveURL(/\/vi$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Danh mục Profile Card/i,
      }),
    ).toBeVisible();
    await expect(page.getByTestId("handcrafted-attribution")).toContainText(
      "RyuuXdd",
    );
    await expect(page.getByTestId("footer-copyright")).toContainText(
      "prfcard bởi RyuuXdd",
    );
    await expect(page.getByTestId("footer-disclaimer")).toContainText(
      /không liên kết/i,
    );
    await expect(page.getByTestId("footer-disclaimer")).toContainText(
      /chủ sở hữu bản quyền tương ứng/i,
    );
    await expect(page.getByTestId("home-impersonation-warning")).toContainText(
      "@ryuuxdd",
    );
    await expect(page.getByTestId("home-impersonation-warning")).toContainText(
      /giả mạo/i,
    );

    const viText = await page.locator("body").innerText();
    expect(viText).not.toMatch(/Epic Seven/i);
    expect(viText).not.toMatch(/PayPal/i);
    expect(viText).not.toMatch(/VietQR/i);
    expect(viText).toContain("Wise, SWIFT Transfer");

    await page.getByTestId("locale-switch-en").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Profile Card Catalog/i,
      }),
    ).toBeVisible();

    const cartRes = await page.request.get("/cart");
    expect(cartRes.status()).toBe(404);
    const webhookRes = await page.request.post("/api/webhooks/vietqr", {
      data: {},
    });
    expect(webhookRes.status()).toBe(404);

    expect(pageErrors).toEqual([]);
    expect(cspErrors).toEqual([]);
    await context.close();
  });

  test("allows direct /seller URL access, rejects public sign-up, and supports Seller sign-in & sign-out", async ({
    page,
  }) => {
    const { email, password } = getE2ESellerCredentials();

    expect(email, "E2E Seller email must be set").toBeTruthy();
    expect(password, "E2E Seller password must be set").toBeTruthy();

    const signUpRes = await page.request.post("/api/auth/sign-up/email", {
      data: {
        email: `blocked-${Date.now()}@example.com`,
        password: "BlockedPassword123!",
        name: "Blocked Visitor",
      },
    });
    expect(signUpRes.status()).toBeGreaterThanOrEqual(400);

    await page.goto("/seller");
    await expect(page).toHaveURL(/\/seller\/login$/);

    const apiResponse = await page.request.get("/api/seller/session");
    expect(apiResponse.status()).toBe(401);

    await page.getByLabel(/Owner Email/i).fill(email!);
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

  test("supports controlled TOTP 2FA enrollment, Revoke All Sessions, 2FA login verification, and clean disable on the isolated E2E account", async ({
    page,
  }) => {
    const { email, password } = getE2ESellerCredentials();

    await page.goto("/seller/login");
    await page.getByLabel(/Owner Email/i).fill(email);
    await page.getByLabel(/Password/i).fill(password);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/seller$/);
    await expect(page.getByTestId("seller-2fa-status")).toHaveText(
      /Not Enabled/i,
    );

    let enrolled = false;
    try {
      // 1. Start TOTP 2FA setup
      await page.getByTestId("enable-2fa-start-btn").click();
      await page.locator("#enable-2fa-password").fill(password);
      await page.getByRole("button", { name: /Continue/i }).click();

      // 2. Read Base32 secret and complete enrollment with live TOTP code
      const secretInput = page.locator("#totp-secret-value");
      await expect(secretInput).toBeVisible();
      const base32Secret = await secretInput.inputValue();
      expect(base32Secret.replace(/\s+/g, "").length).toBeGreaterThanOrEqual(16);

      await page
        .locator("#enable-2fa-totp-code")
        .fill(generateTotpCodeFromSecret(base32Secret));
      await page
        .getByRole("button", { name: /Verify & Activate 2FA/i })
        .click();

      await expect(page.getByTestId("backup-codes-panel")).toBeVisible();
      enrolled = true;
      await page
        .getByRole("button", { name: /I Have Saved My Codes/i })
        .click();
      await expect(page.getByTestId("seller-2fa-status")).toHaveText(
        /Enabled/i,
      );

      // 3. Revoke all sessions -> forced back to /seller/login
      await page.getByTestId("revoke-all-sessions-btn").click();
      await expect(page).toHaveURL(/\/seller\/login$/);

      // 4. Password-only login stops at inline 2FA step
      await page.getByLabel(/Owner Email/i).fill(email);
      await page.getByLabel(/Password/i).fill(password);
      await page.getByRole("button", { name: /Sign In/i }).click();
      await expect(page.getByTestId("seller-2fa-form")).toBeVisible();

      // 5. Verify live TOTP code completes sign-in
      await page
        .locator("#seller-2fa-code")
        .fill(generateTotpCodeFromSecret(base32Secret));
      await page.getByRole("button", { name: /Verify & Continue/i }).click();
      await expect(page).toHaveURL(/\/seller$/);
      await expect(page.getByTestId("seller-role")).toHaveText("SELLER");
      await expect(page.getByTestId("seller-2fa-status")).toHaveText(
        /Enabled/i,
      );
    } finally {
      if (enrolled && /\/seller$/.test(page.url())) {
        const disableBtn = page.getByTestId("disable-2fa-start-btn");
        if (await disableBtn.isVisible()) {
          await disableBtn.click();
          await page.locator("#disable-2fa-password").fill(password);
          await page.getByRole("button", { name: /^Disable 2FA$/i }).click();
          await expect(page.getByTestId("seller-2fa-status")).toHaveText(
            /Not Enabled/i,
          );
        }
      }
    }
  });
});
