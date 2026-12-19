# Page Override: Profile Card Detail (`/[locale]/cards/[slug]`)

> Inherits all tokens, typography, icons, and accessibility rules from [`MASTER.md`](../MASTER.md).

## Layout Structure
1. **Breadcrumb Navigation:**
   - `min-h-11` link back to Catalog (`/`).
2. **Two-Column Detail Layout (`lg:grid lg:grid-cols-12 lg:gap-8`):**
   - **Left Column (`lg:col-span-7`):**
     - Watermarked `aspect-[16/9]` preview frame (`rounded-xl border bg-card`) + `Seller Notes` card (`CardTitle` + description) + 3-step `DeliverySteps` explainer (`In-Game Gift` flow, never disclosing any **Holder Account**).
   - **Right Column (`lg:col-span-5`):**
     - `<h1>` (`font-display text-2xl sm:text-3xl font-bold`), clickable **Tag** links (`/?tag=...`).
     - `ServerSelector`: 6 **Game Server** buttons (`min-h-11`, sold-out options native `disabled` with `"Out of stock"` text), `size-11` quantity stepper with localized `aria-label`s, primary `"Add to Cart (VietQR)"` button (`sonner` toast + inline `"Go to Cart & Checkout"` link).
     - `PriceDisplay` (`size="lg"`), pricing note, and International Discord CTA (`buttonVariants({ variant: "secondary" })`).

## Required States
- **Loading (`loading.tsx`):** `CardDetailLoadingSkeleton` inside `PageShell`.
- **Not Found (`not-found.tsx`):** `EmptyState` with `"Browse Profile Cards"` link.
- **Error (`error.tsx`):** `ErrorState` (`role="alert"`).
