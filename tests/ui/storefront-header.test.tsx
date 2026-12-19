import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StorefrontHeader } from "@/components/storefront-header";
import enMessages from "../../messages/en.json";
import { expectNoAxeViolations } from "./helpers/axe";

const replaceMock = vi.fn();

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
    replace: replaceMock,
    push: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  replaceMock.mockReset();
});

describe("StorefrontHeader", () => {
  it("renders accessible showcase navigation without cart or order links and passes axe", async () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
          <StorefrontHeader />
        </ThemeProvider>
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId("locale-switch-en")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("locale-switch-vi")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByTestId("theme-toggle")).toHaveAccessibleName();
    expect(
      screen.getByRole("link", { name: /Seller Backoffice/i }),
    ).toHaveAttribute("href", "/seller");

    expect(screen.queryByTestId("header-cart-link")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("header-track-order-link"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("header-account-link")).not.toBeInTheDocument();

    await expectNoAxeViolations(container);
  });
});
