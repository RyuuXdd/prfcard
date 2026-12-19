# Scope Reduction to Profile Card Showcase with Direct Discord Contact

**Status**: Accepted (Supersedes ADR-0001, ADR-0002, ADR-0004, ADR-0006; amends ADR-0003, ADR-0005, ADR-0008)

We convert **prfcard** from an online e-commerce storefront into a lean **Profile Card Showcase / Catalog Website**. Visitors browse **Profile Cards**, filter and sort the catalog, inspect per-server availability and reference pricing, and contact the **Seller** directly on Discord to arrange payment and **In-Game Gift** delivery outside the website.

Maintaining automated VietQR checkout, 15-minute atomic stock reservations, webhook reconciliation, payment review queues, buyer accounts, email verification, fulfillment pipelines, and revenue reporting added substantial operational and security complexity for a single-seller catalog where transactions can be arranged cleanly on Discord. Removing the e-commerce domain shrinks the attack surface and maintenance burden while preserving the catalog experience, watermarked preview protection, EN/VI localization, and **Seller** backoffice.

## Decisions Adopted

- **D1 — Simplified Per-Server Inventory (Amends ADR-0003)**: Preserve `HolderAccount` and `CardInstance` (`0–3` remaining **In-Game Gift** copies per instance) and the **Seller** `Holders & Stock` tab so visitors can still filter by **Game Server** and see **Server Stock**, while removing all `StockReservation` logic. The **Seller** updates or **Refills** stock manually after off-site Discord sales.
- **D2 — Dual Reference Pricing without VietQR Branding (Amends ADR-0005)**: Retain independent fixed `priceUsdCents` (`International`) and `priceVnd` (`VND`) reference prices on every `ProfileCard`, renaming the storefront `VietQR` label to neutral `VND` so the UI never implies automated online VietQR checkout.
- **D3 — Clean Database Simplification**: Drop the 8 discontinued e-commerce tables (`order`, `order_item`, `stock_reservation`, `payment_transaction`, `order_item_ign_history`, `order_event`, `refund_record`, `seller_notification`), their 9 obsolete enums, and legacy `BUYER` user records in a forward Prisma migration.
- **D4 — Soft-Archive with Restore for Profile Cards**: Retain `archivedAt` soft-deletion on `ProfileCard` and add **Restore** support in the **Seller** backoffice so archived cards can be re-published safely without losing uploaded watermarked media.
- **D5 — Discord Inquiry Copy UX with Toast Feedback**: Keep `sonner` and add a **Copy Card Details** button on every **Profile Card** detail page (copying title, selected **Game Server** if chosen, and card URL) alongside the primary **Contact Seller on Discord** (`NEXT_PUBLIC_DISCORD_CONTACT_URL`) and **Gallery** (`NEXT_PUBLIC_DISCORD_GALLERY_URL`) buttons.
- **D6 — Unified Dropdown Filter & Sort Toolbar (Amends ADR-0008)**: Replace multi-row server/tag chip bars and collapsible tag drawers in `CatalogBrowser` with a compact single-row responsive toolbar containing:
  1. Search input (`q`)
  2. **Game Server** dropdown (`server`)
  3. **Tag** dropdown (`tag`)
  4. **Sort** dropdown (`sort`: `newest`, `oldest`, `price_asc`, `price_desc`)
  All filter and sort changes preserve viewport scroll position (`{ scroll: false }`).

## Consequences

- Public pages `/cart`, `/orders`, `/orders/[trackingToken]`, `/account/**` and all order, payment, webhook, fulfillment, buyer, notification, and revenue API routes are removed.
- Better Auth restores `disableSignUp: true` and drops `emailVerification` and guest-order merging; only **Seller** accounts bootstrapped manually via CLI can sign in.
- Private Discord webhook alerts (`DISCORD_WEBHOOK_URL`), VietQR environment variables (`VIETQR_*`), and `EmailPort` are removed. Public `NEXT_PUBLIC_DISCORD_CONTACT_URL` and `NEXT_PUBLIC_DISCORD_GALLERY_URL` remain intact.
- **Seller** workspace retains 3 tabs: `Profile Cards`, `Holders & Stock`, and `Tags`.
