import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ShoppingBag } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { expectNoAxeViolations } from "./helpers/axe";

afterEach(() => {
  cleanup();
});

describe("Shared state components", () => {
  it("renders EmptyState with icon, title, description, optional action, and no axe violations", async () => {
    const { container } = render(
      <EmptyState
        icon={<ShoppingBag className="size-7" />}
        title="Your cart is empty"
        description="Browse pre-made Epic Seven Profile Cards."
        action={<a href="/">Browse Profile Cards</a>}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Your cart is empty" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Browse pre-made Epic Seven Profile Cards."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Browse Profile Cards" }),
    ).toHaveAttribute("href", "/");

    await expectNoAxeViolations(container);
  });

  it("renders ErrorState with role=alert, retry trigger, and no axe violations", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    const { container } = render(
      <ErrorState
        title="Something went wrong"
        description="Unable to load storefront."
        retryLabel="Try again"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    const retryButton = screen.getByRole("button", { name: "Try again" });
    await user.click(retryButton);
    expect(onRetry).toHaveBeenCalledTimes(1);

    await expectNoAxeViolations(container);
  });
});
