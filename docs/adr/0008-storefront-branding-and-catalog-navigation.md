# Storefront Positioning, Discord Contact/Gallery CTAs, and Catalog-First UX

> **Status**: Amended by [ADR-0009](./0009-showcase-scope-reduction.md) (branding, catalog-first layout, scroll preservation, and side-by-side Discord Contact/Gallery CTAs remain active; chip-based server/tag filters and the collapsible tag drawer are replaced by the unified dropdown filter & sort toolbar).

The storefront positions itself strictly as a **Profile Card** storefront without naming a specific game title in public copy, opens directly onto the catalog grid (no tall marketing hero), exposes both the **Seller**'s direct Discord profile and Discord **Gallery** next to each other, lists international off-site payment methods as `Wise` and `SWIFT Transfer` (excluding PayPal), and keeps **Tag** filtering ergonomic with scroll preservation and collapsible tag expansion.

Visitors arriving at the storefront want to browse available **Profile Cards** immediately without scrolling past an introductory hero banner, and when filtering by **Tags** or **Game Servers**, jumping back to the top of the page disrupts browsing flow. Collapsing long **Tag** lists to the first 6 tags with an inline expand/collapse toggle keeps the filter bar compact while keeping all tags accessible.

## Considered Options

- **Hero banner above the catalog**: Introduces branding above the fold, but pushes the actual **Profile Card** grid down on desktop and mobile viewports.
- **Full uncollapsed tag bar + default router scroll-to-top**: Simpler markup, but clutters the filter toolbar as the catalog grows and resets viewport scroll position on every filter click.
- **Header link for Gallery**: More prominent globally, but the **Seller** prefers keeping the Discord **Gallery** button grouped alongside the `Contact Seller on Discord` CTA.

## Consequences

- Public UI copy, metadata, and outgoing email notifications refer strictly to **Profile Cards** and in-game delivery without naming a specific game title.
- International Discord CTA copy specifies `(Wise, SWIFT Transfer)` and omits PayPal.
- `NEXT_PUBLIC_DISCORD_CONTACT_URL` defaults to the **Seller**'s Discord profile (`https://discord.com/users/664009119006720020`), and `NEXT_PUBLIC_DISCORD_GALLERY_URL` defaults to the Discord Gallery invite (`https://discord.gg/gBqkQa8VV`), rendered side-by-side wherever `Contact Seller on Discord` appears.
- `CatalogBrowser` navigates filter changes with `{ scroll: false }` and collapses **Tags** past the first 6 items behind a `Show more (+N)` / `Show less` toggle (always keeping any actively selected **Tag** visible).
