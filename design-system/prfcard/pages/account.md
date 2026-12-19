# Page Override: Buyer Account (`/[locale]/account/*`)

> Inherits all tokens, typography, icons, and accessibility rules from [`MASTER.md`](../MASTER.md).

## Layout Structure
1. **Buyer Auth (`/[locale]/account/login`, `/[locale]/account/register`):**
   - `PageShell` (`maxWidth="4xl"` + `SiteFooter`) via `BuyerAuthPageShell`.
   - Centered auth card (`max-w-md mx-auto`) with `h-11` inputs, clear error `role="alert"` banner, and mode switch link.
2. **Account Overview & My Orders (`/[locale]/account`, `/[locale]/account/orders`):**
   - Account summary card showing verified email `StatusBadge` (`text-success`) or unverified warning banner (`border-warning/40 bg-warning/10 text-warning`) with `"Resend verification"` action.
   - Order history cards (`data-testid="buyer-order-card-*"`) with semantic `StatusBadge`, `tabular-nums` totals, **Order Tracking Link** button (`h-11`), and `EmptyState` (`data-testid="buyer-orders-empty"`) when empty.

## Required States
- **Loading (`loading.tsx`):** `FormPageLoadingSkeleton` inside `PageShell`.
- **Error (`role="alert"`):** Preserves form input and announces failure clearly.
