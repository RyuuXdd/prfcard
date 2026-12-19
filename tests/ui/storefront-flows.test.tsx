import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { CatalogBrowser } from "@/components/catalog-browser";
import {
  buildDiscordInquiryMessage,
  ServerSelector,
} from "@/components/server-selector";
import type { ProfileCardRecord } from "@/modules/catalog/catalog.service";
import enMessages from "../../messages/en.json";
import { expectNoAxeViolations } from "./helpers/axe";

const pushMock = vi.fn();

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
  usePathname: () => "/",
  useRouter: () => ({
    replace: vi.fn(),
    push: pushMock,
  }),
}));

afterEach(() => {
  cleanup();
  pushMock.mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
});

const IN_STOCK_CARD: ProfileCardRecord = {
  id: "card-1",
  codeNumber: 1,
  slug: "xdd-001",
  title: "XDD-001",
  description: "Handcrafted fire card",
  previewImageKey: "cards/xdd-001.webp",
  previewImageUrl: "/api/media/cards/xdd-001.webp",
  priceUsdCents: 1200,
  priceVnd: 200000,
  archivedAt: null,
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  updatedAt: new Date("2026-12-01T00:00:00.000Z"),
  tags: [{ id: "tag-1", name: "Fire", slug: "fire" }],
  serverStock: {
    Asia: 2,
    Global: 0,
    Japan: 1,
    Europe: 0,
    Korea: 0,
    Foundry: 0,
  },
};

const OUT_OF_STOCK_CARD: ProfileCardRecord = {
  ...IN_STOCK_CARD,
  id: "card-2",
  codeNumber: 2,
  slug: "xdd-002",
  title: "XDD-002",
  serverStock: {
    Asia: 0,
    Global: 0,
    Japan: 0,
    Europe: 0,
    Korea: 0,
    Foundry: 0,
  },
};

describe("Showcase UI flows", () => {
  it("renders RyuuXdd attribution, splits In-Stock and Out-of-Stock sections, supports all dropdown filters, and passes axe", async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CatalogBrowser
          cards={[IN_STOCK_CARD, OUT_OF_STOCK_CARD]}
          tags={[{ id: "tag-1", name: "Fire", slug: "fire" }]}
          initialQuery=""
          initialTagSlug=""
          initialServer=""
          initialStock="all"
          initialSort="newest"
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId("handcrafted-attribution")).toHaveTextContent(
      /RyuuXdd/i,
    );
    expect(screen.getByTestId("catalog-instock-section")).toContainElement(
      screen.getByTestId("catalog-card-xdd-001"),
    );
    expect(screen.getByTestId("catalog-outofstock-section")).toContainElement(
      screen.getByTestId("catalog-card-xdd-002"),
    );
    expect(
      screen.getByTestId("out-of-stock-overlay-xdd-002"),
    ).toBeInTheDocument();

    await user.selectOptions(
      screen.getByTestId("catalog-stock-select"),
      "out_of_stock",
    );
    expect(pushMock).toHaveBeenLastCalledWith("/?stock=out_of_stock", {
      scroll: false,
    });

    await user.selectOptions(screen.getByTestId("catalog-server-select"), "Asia");
    expect(pushMock).toHaveBeenLastCalledWith("/?server=Asia", {
      scroll: false,
    });

    await user.selectOptions(screen.getByTestId("catalog-tag-select"), "fire");
    expect(pushMock).toHaveBeenLastCalledWith("/?tag=fire", { scroll: false });

    await user.selectOptions(
      screen.getByTestId("catalog-sort-select"),
      "price_asc",
    );
    expect(pushMock).toHaveBeenLastCalledWith("/?sort=price_asc", {
      scroll: false,
    });

    await expectNoAxeViolations(container);

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CatalogBrowser
          cards={[]}
          tags={[{ id: "tag-1", name: "Fire", slug: "fire" }]}
          initialQuery="nonexistent"
          initialTagSlug=""
          initialServer=""
          initialStock="all"
          initialSort="newest"
        />
      </NextIntlClientProvider>,
    );

    expect(
      screen.getByRole("heading", { name: /No Profile Cards match your filters/i }),
    ).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("shows Contact Seller on Discord for in-stock cards and Request Refill for out-of-stock cards", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const { container, rerender } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ServerSelector
          card={{
            id: IN_STOCK_CARD.id,
            slug: IN_STOCK_CARD.slug,
            title: IN_STOCK_CARD.title,
          }}
          serverStock={IN_STOCK_CARD.serverStock}
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId("detail-server-global")).toBeDisabled();
    expect(screen.getByTestId("detail-discord-contact-link")).toHaveTextContent(
      /Contact Owner on Discord/i,
    );
    expect(screen.getByTestId("detail-discord-contact-link")).toHaveAttribute(
      "href",
      "https://discord.com/users/664009119006720020",
    );
    expect(screen.getByTestId("detail-discord-contact-link")).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );
    expect(screen.getByTestId("detail-discord-gallery-link")).toHaveAttribute(
      "href",
      "https://discord.gg/gBqkQa8VV",
    );
    expect(screen.getByTestId("detail-impersonation-warning")).toHaveTextContent(
      /@ryuuxdd/,
    );

    await user.click(screen.getByTestId("detail-server-japan"));
    await user.click(screen.getByTestId("copy-card-details-btn"));
    expect(writeText.mock.calls[0]?.[0]).toContain("XDD-001");
    expect(writeText.mock.calls[0]?.[0]).toContain("Server: Japan");
    expect(toast.success).toHaveBeenCalledTimes(1);
    await expectNoAxeViolations(container);

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ServerSelector
          card={{
            id: OUT_OF_STOCK_CARD.id,
            slug: OUT_OF_STOCK_CARD.slug,
            title: OUT_OF_STOCK_CARD.title,
          }}
          serverStock={OUT_OF_STOCK_CARD.serverStock}
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId("detail-discord-contact-link")).toHaveTextContent(
      /Request Refill/i,
    );
    expect(
      buildDiscordInquiryMessage({
        title: "XDD-002",
        slug: "xdd-002",
        selectedServer: null,
        pageUrl: "https://prfcard.example/cards/xdd-002",
        requestRefill: true,
      }),
    ).toBe(
      "Request Refill — Profile Card: XDD-002 | Link: https://prfcard.example/cards/xdd-002",
    );

    await expectNoAxeViolations(container);
  });
});
