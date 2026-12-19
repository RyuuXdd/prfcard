# prfcard — Full-Project UI/UX Analysis & Implementation Audit

> **Source Basis:** Derived from [`GLOSSARY.md`](../../GLOSSARY.md), Architecture Decision Records [`0001`](../../docs/adr/0001-hybrid-guest-and-account-checkout.md)–[`0007`](../../docs/adr/0007-modular-monolith-and-tech-stack.md), and direct inspection of the live Next.js App Router codebase (Issues #2–#12).  
> **Scope Boundary:** Visual/UX & accessibility implementation covers the entire application (`Storefront`, `Card Detail`, `Cart & Checkout`, `Order Tracking & VietQR`, `Buyer Account`, `Seller Backoffice`) while keeping all payment, webhook, authentication, API, and database behavior strictly untouched.

---

## 1. User Personas & Goals

| Persona | Context & Payment Channel | Primary Goals | Key Friction Risks |
|---|---|---|---|
| **Domestic Buyer** | Vietnamese *Epic Seven* player paying in VND via **VietQR** (ADR-0002). Often browses on mobile in `vi` or `en`. | Browse **Profile Cards**, verify **Server Stock** on their **Game Server**, pay cleanly via QR within the 15-minute **Stock Reservation**, and quickly friend the **Holder Account** to receive their **In-Game Gift**. | Wrong **Game Server** selection, expired 15-minute QR transfer window, unreadable QR on dark backgrounds, missing **Holder Account** instructions. |
| **International Buyer** | Global *Epic Seven* player paying in USD via off-site **Manual Order** arranged on Discord DM (ADR-0002, ADR-0006). | Inspect card previews, see transparent USD pricing without FX distortion (ADR-0005), verify **Server Stock**, and contact the **Seller** on Discord. | Confusion between automated VietQR checkout and manual Discord USD ordering; accidentally assuming USD converts at checkout. |
| **Seller** | Sole owner/operator managing inventory across multiple **Holder Accounts** and 6 **Game Servers** (ADR-0003). | Manage **Profile Cards**, **Tags**, max-3-gift **Card Instances** & **Refills**, reconcile **Payment Review** exceptions, create **Manual Orders**, mark **Order Items** as gifted, and review separated VND/USD revenue. | Table overflow on narrow screens, inconsistent status badge contrast in Light/Dark modes, scanning multi-server **Buyer IGNs** across **Order Items**. |

---

## 2. Full System Sitemap & Information Architecture

```text
prfcard
├── Storefront (Buyer — Public)
│   ├── /[locale] .......................... Catalog (Search, Tag filter, Game Server filter, Hero, Discord CTA)
│   ├── /[locale]/cards/[slug] ........... Profile Card Detail (Watermarked 16:9 art, Dual Price, ServerSelector, Delivery Steps)
│   └── /[locale]/cart ................... Cart & Guest/Buyer Checkout (Buyer IGN per copy, 15-min Stock Reservation trigger)
│
├── Order Tracking & VietQR Payment (Buyer — Public Token / Lookup)
│   ├── /[locale]/orders ................. Order Code + Email lookup & Buyer Account banner
│   └── /[locale]/orders/[trackingToken] . VietQR QR + 15-min countdown, Holder Account reveal, Buyer IGN editor, Cancel/Refund status
│
├── Buyer Account (Optional, ADR-0001)
│   ├── /[locale]/account ................ Redirect / overview
│   ├── /[locale]/account/login .......... Buyer Sign In
│   ├── /[locale]/account/register ....... Buyer Registration (verified-email guest order claiming)
│   └── /[locale]/account/orders ......... Unified My Orders history & email verification banner
│
└── Seller Console (Single-Seller Protected, ADR-0007)
    ├── /[locale]/seller/login ........... Restricted Seller Sign In
    └── /[locale]/seller ................. 7-tab workspace (Cards, Inventory, Orders, Manual Orders, Payment Review, Notifications, Revenue)
```

---

## 3. Codebase UI/UX Audit Findings & Remediation Plan

Auditing all 18+ components and 12 routes revealed the following systemic UI/UX issues relative to `design-system/prfcard/MASTER.md`:

| Severity | Finding | Affected Files | Remediation |
|---|---|---|---|
| **Critical** | **Invisible/low-contrast `text-secondary`:** Components used `text-secondary` expecting bright violet text, whereas `--secondary` in `MASTER.md` is a dark/light surface (`#1C2542` / `#ECEAF3` → ~1.1:1 contrast). | `price-display.tsx`, `server-selector.tsx`, `catalog-browser.tsx`, `order-lookup-client.tsx`, `order-payment-client.tsx`, `cart-checkout-client.tsx`, all `seller-*.tsx`, `page.tsx` | Replace misused `text-secondary` accents/text with `text-highlight` (`#A78BFA` dark / `#6D28D9` light, ≥ 4.5:1) or `text-primary`. |
| **Critical** | **Dark-only hardcoded Tailwind colors:** `text-emerald-300`, `text-amber-300/400`, `text-sky-300`, `bg-emerald-500/15`, etc. break readability in Light theme. | `seller-notification-center.tsx`, `seller-revenue-dashboard.tsx`, `buyer-orders-client.tsx`, `order-payment-client.tsx`, `seller-orders-manager.tsx`, `seller-payment-review-manager.tsx` | Replace with semantic tokens (`text-success`, `text-warning`, `text-highlight`, `text-destructive`) and `<StatusBadge>` verified across both themes. |
| **High** | **Legacy `bg-accent` CTAs & duplicated hardcoded purple gradients:** Every page duplicated `bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.2...),_transparent_55%)]` and legacy rose-era `bg-accent` links. | All route `page.tsx` files, `buyer-auth-page-shell.tsx` | Consolidate into `<PageShell>` using token-driven subtle gold ambient glow and consistent `buttonVariants`. |
| **High** | **Missing mobile navigation & route `loading.tsx` skeletons:** Mobile (`375px`) hid `/orders` and lacked `/account/orders` navigation; routes lacked `loading.tsx`. | `storefront-header.tsx`, `src/app/[locale]/**/loading.tsx` | Add mobile `Sheet` drawer (`Menu` `size-11` button) to `StorefrontHeader`, add `loading.tsx` skeletons (`PageSkeleton`), and attach `SiteFooter` across Buyer pages. |
| **Medium** | **Accessibility & Touch Targets:** Stepper used `aria-label="-"` / `"+"`, `size="sm"` (`36px`), unstyled `<select>` elements lacked consistent height/border contrast, and QR code container needed guaranteed white quiet zone in Dark mode. | `server-selector.tsx`, `cart-checkout-client.tsx`, `order-payment-client.tsx`, `seller-*.tsx` | Upgrade interactive icon controls to `size-11`, use localized descriptive `aria-label`s, add `bg-white p-3` QR quiet zone, wrap Seller tables in `overflow-x-auto`, and apply `tabular-nums` consistently. |

---

## 4. Non-Regression & Business Boundaries

- **Untouched Logic:** Payment calculations, VietQR webhook reconciliation, Better Auth sessions, Prisma queries/migrations, API routes (`src/app/api/**`), domain services (`src/modules/**`), and existing `data-testid` / form field contracts remain 100% unchanged.
- **Privacy Guarantee:** Storefront pages never display **Holder Account** names; **Holder Account** IGNs appear strictly inside post-payment Order Tracking (`order-payment-client.tsx`) and Seller Backoffice (`seller-inventory-manager.tsx`).
