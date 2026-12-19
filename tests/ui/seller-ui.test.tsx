import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SellerCatalogManager } from "@/components/seller-catalog-manager";
import { SellerLoginForm } from "@/components/seller-login-form";
import type { ProfileCardRecord } from "@/modules/catalog/catalog.service";
import enMessages from "../../messages/en.json";
import { expectNoAxeViolations } from "./helpers/axe";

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
  },
}));

afterEach(() => {
  cleanup();
});

const ARCHIVED_CARD: ProfileCardRecord = {
  id: "card-archived-1",
  slug: "archived-card",
  title: "Archived Card",
  description: "Archived sample",
  previewImageKey: "cards/archived-card.webp",
  previewImageUrl: "/api/media/cards/archived-card.webp",
  priceUsdCents: 1500,
  priceVnd: 250000,
  archivedAt: new Date("2026-12-08T10:00:00.000Z"),
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  updatedAt: new Date("2026-12-08T10:00:00.000Z"),
  tags: [],
  serverStock: {
    Asia: 0,
    Global: 0,
    Japan: 0,
    Europe: 0,
    Korea: 0,
    Foundry: 0,
  },
};

describe("Seller Backoffice UI", () => {
  it("renders SellerLoginForm cleanly without axe violations", async () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SellerLoginForm />
      </NextIntlClientProvider>,
    );

    expect(screen.getByLabelText(/Seller Email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Sign In/i }),
    ).toBeInTheDocument();

    await expectNoAxeViolations(container);
  });

  it("renders only the 3 Showcase tabs and exposes Restore action for archived cards", async () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SellerCatalogManager
          initialCards={[ARCHIVED_CARD]}
          initialTags={[]}
          initialHolderAccounts={[]}
          initialCardInstances={[]}
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId("seller-tab-cards")).toBeInTheDocument();
    expect(screen.getByTestId("seller-tab-inventory")).toBeInTheDocument();
    expect(screen.getByTestId("seller-tab-tags")).toBeInTheDocument();

    expect(screen.queryByTestId("seller-tab-orders")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("seller-tab-paymentReview"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("seller-tab-notifications"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("seller-tab-revenue")).not.toBeInTheDocument();

    expect(screen.getByTestId("restore-card-archived-card")).toBeInTheDocument();

    await expectNoAxeViolations(container);
  });
});
