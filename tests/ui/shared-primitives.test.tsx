import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CheckCircle2 } from "lucide-react";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PriceDisplay } from "@/components/price-display";
import { StatusBadge } from "@/components/shared/status-badge";
import { StorefrontHeader } from "@/components/storefront-header";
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
  usePathname: () => "/",
  useRouter: () => ({
    replace: vi.fn(),
    push: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
});

describe("Shared primitives & mobile navigation", () => {
  it("renders PriceDisplay with independent USD and VND formatted amounts and tabular-nums", async () => {
    const { container } = render(
      <PriceDisplay
        priceUsdCents={1500}
        priceVnd={250000}
        internationalLabel="International"
        vndLabel="VND"
      />,
    );

    expect(screen.getByTestId("price-usd")).toHaveTextContent("$15");
    expect(screen.getByTestId("price-usd")).toHaveClass("tabular-nums");
    expect(screen.getByTestId("price-vnd")).toHaveTextContent("250,000 VND");
    expect(screen.getByTestId("price-vnd")).toHaveClass("tabular-nums");
    expect(screen.getByText("International")).toBeInTheDocument();
    expect(screen.getByText("VND")).toBeInTheDocument();

    await expectNoAxeViolations(container);
  });

  it("renders StatusBadge across semantic tones without axe violations", async () => {
    const { container } = render(
      <div className="flex gap-2">
        <StatusBadge tone="success" icon={<CheckCircle2 className="size-3.5" />}>
          Active
        </StatusBadge>
        <StatusBadge tone="warning">Low Stock</StatusBadge>
        <StatusBadge tone="destructive">Out of Stock</StatusBadge>
        <StatusBadge tone="highlight">Discord</StatusBadge>
      </div>,
    );

    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Low Stock")).toBeInTheDocument();
    expect(screen.getByText("Out of Stock")).toBeInTheDocument();
    expect(screen.getByText("Discord")).toBeInTheDocument();

    await expectNoAxeViolations(container);
  });

  it("opens and closes StorefrontHeader mobile Sheet drawer cleanly", async () => {
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
          <StorefrontHeader />
        </ThemeProvider>
      </NextIntlClientProvider>,
    );

    const trigger = screen.getByTestId("mobile-menu-trigger");
    await user.click(trigger);

    expect(
      screen.getByRole("dialog", { name: /Navigation/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(
      screen.queryByRole("dialog", { name: /Navigation/i }),
    ).not.toBeInTheDocument();
  });
});
