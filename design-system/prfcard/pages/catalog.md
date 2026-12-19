# Page Override: Catalog (`/[locale]`)

> Inherits all tokens, typography, icons, and accessibility rules from [`MASTER.md`](../MASTER.md).

## Layout Structure
1. **Storefront Hero (`PageShell` `maxWidth="6xl"` + `SiteFooter`):**
   - Rounded banner (`rounded-2xl border bg-card p-7 sm:p-10`) inside `PageShell`.
   - `Badge` + `<h1>` (`font-display text-3xl sm:text-5xl font-bold`): Preserves `"Curated Epic Seven Profile Cards..."` (EN) / `"Profile Card Epic Seven làm sẵn..."` (VI).
   - Supported **Game Servers** chip strip.
2. **Catalog Browser (`CatalogBrowser`):**
   - Header bar: `<h2>` title + live `aria-live="polite"` result count + search form (`Input` `h-11` + `Button`).
   - Filter strips: **Game Server** pills (`min-h-10`, clear active primary state) and **Tag** pills (`TagIcon` + name) + `"Clear filters"` action.
3. **Catalog Grid:**
   - Responsive columns: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6`.
   - Each card uses `aspect-[16/9]` watermarked preview image, title, per-server stock badges (`StatusBadge` / `Badge`), tag pills, and `PriceDisplay`. Hover applies `--shadow-glow` without layout shift.
4. **International / Custom Commission Callout:**
   - High-contrast card with `data-testid="discord-contact-link"` using `buttonVariants({ variant: "secondary" })`.

## Required States
- **Loading (`loading.tsx`):** `CatalogLoadingSkeleton` inside `PageShell`.
- **Empty:** `EmptyState` distinguishing between no matching filter results (with `"Clear filters"` action) and no listed **Profile Cards**.
- **Error (`error.tsx`):** `ErrorState` (`role="alert"`) with retry button.
