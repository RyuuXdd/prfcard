# Page Override: Cart & Guest Checkout (`/[locale]/cart`)

> Inherits all tokens, typography, icons, and accessibility rules from [`MASTER.md`](../MASTER.md).

## Layout Structure
1. **Page Header (`PageShell` `maxWidth="6xl"` + `SiteFooter`):**
   - `min-h-11` back link to Catalog, `<h1>` (`font-display text-3xl font-bold`), concise 15-minute **Stock Reservation** subtitle.
2. **Two-Column Desktop Layout (`lg:grid lg:grid-cols-12 lg:gap-8`):**
   - **Left Column (`lg:col-span-7`):** Cart **Order Item** list — thumbnail (`aspect-[16/9]`), linked title, `StatusBadge` for **Game Server**, unit prices (`tabular-nums`), `size-11` quantity stepper, and `size-11` remove button with descriptive `aria-label`.
   - **Right Column (`lg:col-span-5`):** Sticky summary & checkout form (`lg:sticky lg:top-24`):
     - Separated **VietQR Total (VND)** and **International Reference (USD via Discord)** (`tabular-nums`, never summed).
     - Signed-in Buyer banner (`StatusBadge` / semantic info box) or Guest sign-in hint.
     - Contact Email, per-copy **Buyer IGN** inputs (`h-11`), optional Order Notes, and primary `"Reserve Stock & Generate VietQR"` submit button (`h-12`).

## Required States
- **Loading (`loading.tsx`):** `FormPageLoadingSkeleton` inside `PageShell`.
- **Empty Cart:** `EmptyState` (`ShoppingBag` icon) with `"Browse Profile Cards"` CTA (`data-testid="empty-cart-browse"` preserved).
- **Error:** `role="alert"` destructive banner preserving user inputs.
