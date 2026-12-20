import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SellerCatalogManager } from "@/components/seller-catalog-manager";
import { SellerLoginForm } from "@/components/seller-login-form";
import { SellerSecurityPanel } from "@/components/seller-security-panel";
import type { ProfileCardRecord } from "@/modules/catalog/catalog.service";
import type { HolderAccountRecord } from "@/modules/inventory/inventory.service";
import { authClient } from "@/modules/identity/auth-client";
import enMessages from "../../messages/en.json";
import { expectNoAxeViolations } from "./helpers/axe";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => "/seller",
  useRouter: () => ({
    replace: vi.fn(),
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@/modules/identity/auth-client", () => ({
  authClient: {
    signIn: { email: vi.fn() },
    signOut: vi.fn(),
    revokeSessions: vi.fn(),
    twoFactor: {
      enable: vi.fn(),
      verifyTotp: vi.fn(),
      verifyBackupCode: vi.fn(),
      generateBackupCodes: vi.fn(),
      disable: vi.fn(),
    },
  },
}));

afterEach(() => {
  cleanup();
});

const OUT_OF_STOCK_ACTIVE_CARD: ProfileCardRecord = {
  id: "card-oos-1",
  codeNumber: 1,
  slug: "xdd-001",
  title: "XDD-001",
  description: "Sample card",
  previewImageKey: "cards/xdd-001.webp",
  previewImageUrl: "/api/media/cards/xdd-001.webp",
  originalImageUrl: "/api/seller/cards/card-oos-1/original-image?v=1",
  priceUsdCents: 700,
  priceVnd: 79000,
  archivedAt: null,
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  updatedAt: new Date("2026-12-08T00:00:00.000Z"),
  tags: [{ id: "tag-1", name: "Wuwa", slug: "wuwa" }],
  serverStock: {
    Asia: 0,
    Global: 0,
    Japan: 0,
    Europe: 0,
    Korea: 0,
    Foundry: 0,
  },
  instances: [
    {
      id: "inst-1",
      gameServer: "Asia",
      holderAccountId: "holder-1",
      holderInGameName: "RyuuAsia01",
      remainingGifts: 0,
    },
  ],
};

const ARCHIVED_CARD: ProfileCardRecord = {
  ...OUT_OF_STOCK_ACTIVE_CARD,
  id: "card-archived-2",
  codeNumber: 2,
  slug: "xdd-002",
  title: "XDD-002",
  archivedAt: new Date("2026-12-08T10:00:00.000Z"),
  instances: [],
};

const SAMPLE_HOLDER: HolderAccountRecord = {
  id: "holder-1",
  gameServer: "Asia",
  inGameName: "RyuuAsia01",
  notes: "Main Asia",
  archivedAt: null,
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  updatedAt: new Date("2026-12-01T00:00:00.000Z"),
  cardCount: 1,
  maxCards: 10,
  inStockCount: 0,
  outOfStockCount: 1,
  isInStock: false,
  cards: [
    {
      cardInstanceId: "inst-1",
      profileCardId: "card-oos-1",
      title: "XDD-001",
      slug: "xdd-001",
      previewImageUrl: "/api/media/cards/xdd-001.webp",
      archivedAt: null,
      remainingGifts: 0,
      isInStock: false,
    },
  ],
};

describe("Seller Backoffice UI", () => {
  it("renders SellerLoginForm cleanly without axe violations", async () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SellerLoginForm />
      </NextIntlClientProvider>,
    );

    expect(screen.getByLabelText(/Owner Email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Owner Email/i)).not.toHaveAttribute(
      "placeholder",
      "seller@prfcard.local",
    );
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Sign In/i }),
    ).toBeInTheDocument();

    await expectNoAxeViolations(container);
  });

  it("transitions SellerLoginForm to inline TOTP/backup code verification on twoFactorRedirect", async () => {
    const user = userEvent.setup();
    vi.mocked(authClient.signIn.email).mockResolvedValueOnce({
      data: { twoFactorRedirect: true },
      error: null,
    } as never);

    const { container } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SellerLoginForm />
      </NextIntlClientProvider>,
    );

    await user.type(screen.getByLabelText(/Owner Email/i), "owner@example.com");
    await user.type(screen.getByLabelText(/Password/i), "StrongPassword123!");
    await user.click(screen.getByRole("button", { name: /Sign In/i }));

    expect(await screen.findByTestId("seller-2fa-form")).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Authenticator Code/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Use a backup code instead/i }),
    );
    expect(
      screen.getByLabelText(/Backup Recovery Code/i),
    ).toBeInTheDocument();

    await expectNoAxeViolations(container);
  });

  it("renders SellerSecurityPanel with 2FA setup prompt and Revoke All Sessions control without axe violations", async () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SellerSecurityPanel
          twoFactorEnabled={false}
          twoFactorSetupRequired={true}
        />
      </NextIntlClientProvider>,
    );

    expect(
      screen.getByTestId("seller-2fa-required-banner"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("seller-2fa-status")).toHaveTextContent(
      /Not Enabled/i,
    );
    expect(screen.getByTestId("enable-2fa-start-btn")).toBeInTheDocument();
    expect(screen.getByTestId("revoke-all-sessions-btn")).toBeInTheDocument();
    expect(screen.getByTestId("revoke-all-sessions-btn")).toHaveTextContent(
      /Revoke All Sessions/i,
    );

    await expectNoAxeViolations(container);
  });

  it("renders 3 tabs (cards, holders, tags), opens Create/Refill modal with inline + tags & server stock, and shows Holders detail", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SellerCatalogManager
          initialCards={[OUT_OF_STOCK_ACTIVE_CARD, ARCHIVED_CARD]}
          initialTags={[{ id: "tag-1", name: "Wuwa", slug: "wuwa" }]}
          initialHolderAccounts={[SAMPLE_HOLDER]}
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId("seller-tab-cards")).toBeInTheDocument();
    expect(screen.getByTestId("seller-tab-holders")).toBeInTheDocument();
    expect(screen.getByTestId("seller-tab-tags")).toBeInTheDocument();
    expect(screen.getByTestId("restore-card-xdd-002")).toBeInTheDocument();

    // Clicking Refill (3) opens modal with existing Asia allocation pre-filled to 3
    await user.click(screen.getByTestId("refill-card-xdd-001"));
    expect(screen.getByTestId("seller-card-form-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("alloc-stock-input-asia-0")).toHaveValue(3);

    // Inline + Tag creator:
    // 1. Opening input leaves + New tag disabled while empty (including whitespace)
    await user.click(screen.getByTestId("inline-tag-add-btn"));
    expect(screen.getByTestId("inline-tag-add-btn")).toBeDisabled();
    await user.type(screen.getByTestId("inline-tag-input"), "   ");
    expect(screen.getByTestId("inline-tag-add-btn")).toBeDisabled();

    // 2. Typing non-empty tag enables + New tag -> clicking commits directly without Enter and stays open for next tag
    await user.clear(screen.getByTestId("inline-tag-input"));
    await user.type(screen.getByTestId("inline-tag-input"), "WW");
    expect(screen.getByTestId("inline-tag-add-btn")).toBeEnabled();
    await user.click(screen.getByTestId("inline-tag-add-btn"));
    expect(screen.getByTestId("pending-inline-tag-ww")).toBeInTheDocument();
    expect(screen.getByTestId("inline-tag-input")).toHaveValue("");
    expect(screen.getByTestId("inline-tag-add-btn")).toBeDisabled();

    // 3. Pressing Enter commits the next tag and collapses input
    await user.type(screen.getByTestId("inline-tag-input"), "ZZZ{enter}");
    expect(screen.getByTestId("pending-inline-tag-zzz")).toBeInTheDocument();
    expect(screen.queryByTestId("inline-tag-input")).not.toBeInTheDocument();
    expect(screen.getByTestId("inline-tag-add-btn")).toBeEnabled();

    // 4. Duplicate tag shows warning and is skipped
    await user.click(screen.getByTestId("inline-tag-add-btn"));
    await user.type(screen.getByTestId("inline-tag-input"), "Wuwa{enter}");
    expect(
      screen.getByTestId("inline-tag-duplicate-notice"),
    ).toBeInTheDocument();

    // 5. Removing pending tag via x inside pill works cleanly
    await user.click(screen.getByTestId("remove-inline-tag-zzz"));
    expect(
      screen.queryByTestId("pending-inline-tag-zzz"),
    ).not.toBeInTheDocument();

    // Preview cropper opens cleanly over the card form dialog with the true original URL and zero axe violations
    await user.click(screen.getByTestId("open-crop-preview-btn"));
    expect(screen.getByTestId("image-crop-dialog")).toBeInTheDocument();
    const cropViewportImg = screen
      .getByTestId("crop-viewport")
      .querySelector("img");
    expect(cropViewportImg).toHaveAttribute(
      "src",
      "/api/seller/cards/card-oos-1/original-image?v=1",
    );
    expect(screen.getByTestId("crop-zoom-slider")).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
    await user.click(screen.getByTestId("crop-cancel-btn"));
    expect(screen.queryByTestId("image-crop-dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("seller-card-form-dialog")).toBeInTheDocument();

    await user.click(screen.getByTestId("card-form-cancel-btn"));
    expect(
      screen.queryByTestId("seller-card-form-dialog"),
    ).not.toBeInTheDocument();

    // Holders tab shows derived Out of Stock badge and detail modal listing cards
    await user.click(screen.getByTestId("seller-tab-holders"));
    expect(screen.getByTestId("holder-status-RyuuAsia01")).toHaveTextContent(
      /Out of Stock/i,
    );
    await user.click(screen.getByTestId("view-holder-cards-RyuuAsia01"));
    expect(
      screen.getByTestId("holder-detail-card-xdd-001"),
    ).toBeInTheDocument();

    await expectNoAxeViolations(container);
  });
});
