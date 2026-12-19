# prfcard Design System — Master Source of Truth

> **Status:** Active  
> **Scope:** Global design tokens, visual direction, component inventory, accessibility rules, and pre-delivery checklist for `prfcard`.  
> **Page Overrides:** Check `design-system/prfcard/pages/<page>.md` when implementing a specific route. If a page override exists, its layout and state rules extend or override this file; otherwise follow `MASTER.md` exclusively.

---

## 1. Product Context

`prfcard` is a single-Seller storefront for purchasing pre-made *Epic Seven* **Profile Cards** delivered directly via **In-Game Gift**.

- **Architecture Basis:** Built atop the `prfcard` walking skeleton (`Next.js 16.5.0` App Router, `next-intl 4.16.3` with `localePrefix: "as-needed"`, `Prisma 7.10.1`, `Better Auth 1.7.29`, `Vitest 4.1.12`).
- **Domain & Hybrid Model:** C2C gaming digital collectible storefront + streamlined e-commerce checkout.
- **Languages:** Bilingual **English (`en`, default)** and **Vietnamese (`vi`)** via `next-intl` (`/` defaults to `en`, `/vi` serves Vietnamese). `StorefrontHeader` retains direct `EN`/`VI` toggle buttons (`data-testid="locale-switch-en"` / `"locale-switch-vi"`), Theme Toggle, Cart Button, and `/seller` portal link.
- **International Contact:** Discord contact link uses `getPublicDiscordContactUrl(process.env)` (falling back to `https://discord.com` when `NEXT_PUBLIC_DISCORD_CONTACT_URL` is unset).
- **Dual Independent Pricing (ADR-0005):** Every **Profile Card** maintains independent fixed prices for **VietQR** (VND integer) and **International** (USD cents). Never display FX-converted estimates or blindly sum VND and USD totals.
- **Per-Server Inventory (ADR-0003):** Availability is tracked per **Game Server** (`ASIA`, `GLOBAL`, `JAPAN`, `EUROPE`, `KOREA`, `FOUNDRY`) as **Server Stock** (sum of remaining **In-Game Gift** copies across active **Card Instances**).
- **Security & Privacy Boundary:** **Holder Account** names are **never** disclosed on the public storefront, catalog, detail, or cart views. They are revealed only after payment confirmation (out of scope for the current storefront UI).

---

## 2. Visual Style — "Dark Fantasy Premium"

- **Direction:** Modern flat-dark UI with deep navy surfaces, restrained warm gold primary actions, and soft violet secondary highlights. Restrained gold ring/glow is reserved strictly for interactive hover and selected states.
- **Surface Discipline:** Clean 1px hairline borders on flat elevated cards. The only translucent/blurred element in the entire system is the sticky site header (`backdrop-blur-md` with translucent surface), keeping body content crisp and high-contrast.
- **Default Theme:** Dark theme (`class="dark"` default) paired with full Light theme parity (`next-themes`).

### Rejected Generator Outputs (Audit Record)
During design-system exploration with `ui-ux-pro-max`, two raw generator presets were evaluated and deliberately rejected:
1. **3D & Hyperrealism (`Russo One` + WebGL/3D):** High performance cost, motion/accessibility risks, and `Russo One` lacks Vietnamese diacritic support.
2. **Liquid Glass / Scroll-Triggered Storytelling (`Cormorant`):** Apple-chrome translucency and chapter-based scroll-scrubbing do not fit a fast-browsing digital storefront catalog, and `Cormorant` lacks Vietnamese diacritics for clean UI body/heading legibility.

---

## 3. Color Tokens

All colors are defined as CSS custom properties in `src/app/globals.css` using exact hex values and registered in Tailwind v4 `@theme inline`. Components must never hardcode hex values.

### Dark Theme (Default — `.dark`)

| Token | CSS Variable | Hex | Role |
|---|---|---|---|
| Background | `--background` | `#0B1020` | Primary page canvas |
| Foreground | `--foreground` | `#E6E9F2` | Primary body & heading text |
| Card | `--card` | `#121A30` | Elevated card & panel surface |
| Card Foreground | `--card-foreground` | `#E6E9F2` | Text on card surfaces |
| Popover | `--popover` | `#141C34` | Menus, dropdowns, sheets |
| Popover Foreground | `--popover-foreground` | `#E6E9F2` | Text inside popovers |
| Primary | `--primary` | `#E2B54A` | Primary CTA, active brand gold |
| Primary Foreground | `--primary-foreground` | `#1A1405` | Text on primary gold fills |
| Secondary | `--secondary` | `#1C2542` | Secondary buttons & surfaces |
| Secondary Foreground | `--secondary-foreground` | `#E6E9F2` | Text on secondary surfaces |
| Muted | `--muted` | `#172040` | Subtle containers, skeleton base |
| Muted Foreground | `--muted-foreground` | `#9AA3BF` | Captions, metadata, helper copy |
| Accent | `--accent` | `#1E2748` | Interactive hover surface |
| Accent Foreground | `--accent-foreground` | `#F2F4FA` | Text on hover surface |
| Destructive | `--destructive` | `#DC2626` | Error states, remove actions |
| Destructive Foreground | `--destructive-foreground` | `#FFFFFF` | Text on destructive fills |
| Border | `--border` | `#26304F` | 1px card & divider hairlines |
| Input | `--input` | `#5B6690` | Form control borders |
| Ring | `--ring` | `#E2B54A` | Keyboard focus-visible outline |
| Highlight | `--highlight` | `#A78BFA` | Violet accent for Tags & active filters |
| Success | `--success` | `#34D399` | Available stock & confirmation cues |
| Warning | `--warning` | `#FBBF24` | Stock mismatch / caution alerts |

### Light Theme (`:root`)

| Token | CSS Variable | Hex | Role |
|---|---|---|---|
| Background | `--background` | `#F7F6F2` | Warm alabaster page canvas |
| Foreground | `--foreground` | `#10162B` | Deep navy primary text |
| Card | `--card` | `#FFFFFF` | Elevated card surface |
| Card Foreground | `--card-foreground` | `#10162B` | Text on card surfaces |
| Popover | `--popover` | `#FFFFFF` | Menus, dropdowns, sheets |
| Popover Foreground | `--popover-foreground` | `#10162B` | Text inside popovers |
| Primary | `--primary` | `#C08A1E` | Primary CTA, rich burnished gold |
| Primary Foreground | `--primary-foreground` | `#160F02` | Text on primary gold fills |
| Secondary | `--secondary` | `#ECEAF3` | Soft lavender-tinted secondary surface |
| Secondary Foreground | `--secondary-foreground` | `#1B2240` | Text on secondary surfaces |
| Muted | `--muted` | `#EEECE6` | Subtle containers, skeleton base |
| Muted Foreground | `--muted-foreground` | `#4B5370` | Captions, metadata, helper copy |
| Accent | `--accent` | `#ECE9DF` | Interactive hover surface |
| Accent Foreground | `--accent-foreground` | `#10162B` | Text on hover surface |
| Destructive | `--destructive` | `#DC2626` | Error states, remove actions |
| Destructive Foreground | `--destructive-foreground` | `#FFFFFF` | Text on destructive fills |
| Border | `--border` | `#DDD9CE` | 1px card & divider hairlines |
| Input | `--input` | `#7C8293` | Form control borders |
| Ring | `--ring` | `#8A6414` | Keyboard focus-visible outline |
| Highlight | `--highlight` | `#6D28D9` | Violet accent for Tags & active filters |
| Success | `--success` | `#047857` | Available stock & confirmation cues |
| Warning | `--warning` | `#B45309` | Stock mismatch / caution alerts |

### Contrast Requirements (Automated Verification)
- **Normal text (>= 4.5:1):** `foreground/background`, `card-foreground/card`, `popover-foreground/popover`, `muted-foreground` against `background`, `muted`, and `card`, `primary-foreground/primary`, `secondary-foreground/secondary`, `accent-foreground/accent`, `destructive-foreground/destructive`, `highlight/background`, `highlight/card`, `success/background`, `warning/background`.
- **Non-text UI (>= 3.0:1):** `ring/background`, `input/background`.
- **Exception rule:** Hex values above must be used as-is; adjust lightness slightly while preserving hue only if automated contrast tests fail.

---

## 4. Typography

- **Display & Headings (`--font-display`):** `Chakra Petch` (weights `600`, `700`). Sharp geometric sci-fi/fantasy character with full Vietnamese diacritic support.
- **Body & UI (`--font-sans`):** `Be Vietnam Pro` (weights `400`, `500`, `600`, `700`). Engineered specifically for crisp bilingual English and Vietnamese readability.
- **Loading Strategy:** Self-hosted via `@fontsource/chakra-petch` and `@fontsource/be-vietnam-pro` so fonts bundle reliably offline without runtime Google Fonts dependencies.

### Type Scale
| Role | Tailwind Class | Size / Line Height | Font Family |
|---|---|---|---|
| Display / Hero | `text-4xl` (`44px` on `md+`) | `2.25rem–2.75rem` / `1.15` | `font-display font-bold` |
| Heading 1 | `text-3xl` | `1.875rem` / `1.2` | `font-display font-bold` |
| Heading 2 | `text-2xl` | `1.5rem` / `1.25` | `font-display font-semibold` |
| Heading 3 | `text-xl` | `1.25rem` / `1.3` | `font-display font-semibold` |
| Body | `text-base` | `1rem` (`16px`) / `1.6` | `font-sans font-normal` |
| Small / UI | `text-sm` | `0.875rem` (`14px`) / `1.5` | `font-sans` |
| Caption / Badge | `text-xs` | `0.75rem` (`12px`) / `1.3` | `font-sans font-medium` |

- **Body minimum:** Never set long-form or primary body copy below `14px` (`text-sm`).
- **Numeric alignment:** Always apply `tabular-nums` to VND/USD prices, **Server Stock** counts, cart quantities, and counts.

---

## 5. Spacing & Layout Grid

- **Base unit:** `4px` (Tailwind standard scale).
- **Vertical section rhythm:** `16px` (`gap-4`), `24px` (`gap-6`), `32px` (`py-8`), `48px` (`py-12`).
- **Page container:** `mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8`.

---

## 6. Border Radius

- **Base radius token:** `--radius: 0.75rem` (`12px`).
- **Cards & Panels:** `rounded-xl` (`12px`).
- **Inputs, Buttons, Selects:** `rounded-lg` (`8px`).
- **Tag Chips & Status Badges:** `rounded-full`.

---

## 7. Borders & Elevation Shadows

- **Borders:** `1px solid var(--border)` on all cards, filter panels, and summary containers.
- **Resting elevation:** `shadow-sm` on cards at rest.
- **Hover / Selected Glow (`--shadow-glow`):**
  - Dark: `0 0 0 1px rgba(226, 181, 74, 0.55), 0 8px 24px -6px rgba(226, 181, 74, 0.22)`
  - Light: `0 0 0 1px rgba(192, 138, 30, 0.45), 0 8px 24px -6px rgba(192, 138, 30, 0.16)`
- **No layout shift:** Hover/focus elevation must never alter border width or box dimensions.

---

## 8. Motion & Reduced Motion

- **Hover & color transitions:** `150ms` (`duration-150 ease-out`).
- **Enter transitions (drawers, popovers, toasts):** `200ms` (`duration-200 ease-out`).
- **Exit transitions:** Faster than entries (`150ms`).
- **Allowed properties:** Only `transform`, `opacity`, `color`, `background-color`, `border-color`, `box-shadow`. Never animate layout dimensions (`width`, `height`, `margin`, `padding`).
- **Reduced motion:** Global `@media (prefers-reduced-motion: reduce)` rule in `globals.css` collapses animation/transition durations to near-zero (`0.01ms`) and disables smooth scrolling.

---

## 9. Iconography

- **Library:** `lucide-react` exclusively, consistent `2px` stroke width (`strokeWidth={2}`).
- **Size tokens:**
  - `16px` (`size-4`): Inline badges, breadcrumbs, stepper icons, input prefixes.
  - `20px` (`size-5`): Button icons, toast status icons, filter toggles.
  - `24px` (`size-6`): Navigation header icons, empty/error state illustrations (`size-10` inside circular container).
- **Accessibility semantics:**
  - Icons paired with visible text labels MUST carry `aria-hidden="true"`.
  - Icon-only buttons MUST provide a descriptive `aria-label` (and `aria-pressed` / `aria-expanded` where applicable).
- **Zero Emojis:** Never use Unicode emojis anywhere in UI components, messages, or badges.

---

## 10. Breakpoints & Responsive Grid

- **Verification viewports:** `375px` (mobile), `768px` (tablet), `1024px` (small desktop), `1440px` (wide desktop).
- **Catalog grid:** `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` (`gap-6`), matching `aspect-[16/9]` watermarked **Profile Card** previews.
- **Navigation chrome:** Sticky `StorefrontHeader` with desktop links + mobile `Sheet` drawer (`< sm`) for Storefront, Order Tracking, Buyer Account, and Seller Backoffice.
- **Data tables (Seller Backoffice):** Always wrapped in `overflow-x-auto` containers for clean horizontal scrolling on mobile/tablet without viewport overflow.

---

## 11. Component Inventory & State Matrix

### Core Interactive Controls
- **Button (`src/components/ui/button.tsx`):**
  - Variants: `default` (primary gold), `secondary`, `accent`, `outline`, `ghost`, `destructive`, `link`.
  - Default height: `h-11` (`44px`) for touch-target compliance; icon buttons `size-11` (`44px x 44px`).
  - States: `hover` (`150ms`), `active`, `focus-visible` (`2px` `--ring` + offset), `disabled` (native `disabled`, `opacity-50`), `loading` (`aria-busy="true"`), `success` (`sonner` toast / inline feedback).

### Shared Layout & Domain Components
| Component | Purpose | Key Rules |
|---|---|---|
| `PageShell` | Unified route chrome | Renders `StorefrontHeader`, subtle primary ambient gradient, `<main id="main-content">` (`maxWidth` container), and optional `SiteFooter` |
| `StatusBadge` | Theme-safe semantic status pill | Maps `neutral`, `primary`, `highlight`, `success`, `warning`, `destructive` + optional `lucide-react` icon (`aria-hidden="true"`) — never uses dark-only Tailwind hues |
| `PriceDisplay` | Dual independent price block | Always renders **International** (USD) and **VietQR** (VND) using `font-display`, `tabular-nums`, and `text-highlight` badge |
| `CatalogBrowser` | Storefront search, Tag & server filters | Live `aria-live="polite"` count, `aspect-[16/9]` watermarked preview, `--shadow-glow` card hover, `EmptyState` |
| `ServerSelector` | Storefront detail server picker & stepper | All 6 **Game Servers** (`min-h-11`), disabled sold-out states, `size-11` quantity stepper (`aria-label` localized), `sonner` toast |
| `PageSkeleton` | Route `loading.tsx` skeletons | `CatalogLoadingSkeleton`, `CardDetailLoadingSkeleton`, `FormPageLoadingSkeleton`, `WorkspaceLoadingSkeleton` |
| `EmptyState` | Zero-result / empty-cart / 404 feedback | Vector icon, heading, explanation, optional CTA button/link |
| `ErrorState` | Recoverable runtime error feedback | `role="alert"`, vector icon, clear message, retry button |

---

## 12. Accessibility Rules

1. **Landmarks & Skip Link:** Every page includes `<SkipLink />` jumping to `#main-content`, `<header>`, `<main id="main-content">`, and `<footer>`.
2. **Document Language:** `<html lang={locale}>` reflects `en` or `vi`.
3. **Never Color-Only:** Availability and warnings always pair color with explicit text (e.g., `"3 left"`, `"Sold out"`, warning icon + `"Only 2 left on Asia"`).
4. **Minimum Touch Target:** Interactive controls and icon buttons are at least `44px x 44px` (`h-11` / `size-11`).
5. **Focus Visibility & Header Clearance:** `scroll-padding-top: 5rem` ensures keyboard-focused elements are never hidden behind the sticky `h-16` header.
6. **Live Announcements:** Filter result counts use `aria-live="polite"`; validation, stock conflicts, and error boundaries use `role="alert"`.

---

## 13. Content & Voice (Glossary Alignment)

Always use official terms from `GLOSSARY.md`:
- **Use:** **Profile Card**, **Tag**, **Game Server**, **Server Stock**, **In-Game Gift**, **Buyer IGN**, **Holder Account**, **Seller**, **Order Item**.
- **Avoid:** product, item (as card noun), template, listing, category, region, realm, shard, user (when referring to Buyer), admin, vendor, delivery/shipment (prefer **In-Game Gift**).
- **Dual price labels:** Always label as **VietQR** (VND) and **International** (USD).
- **Exact stock copy:** Show exact **Server Stock** numbers (e.g., `"3 left"` / `"Còn 3"` or `"Available on 3 servers"`). Do not invent arbitrary "low stock" urgency thresholds.

---

## 14. Anti-Patterns to Avoid

- Emoji characters used as UI icons or status indicators.
- 3D/WebGL scenes, parallax scroll effects, or heavy layout-shifting animations.
- Color-only stock or error indicators without accompanying text.
- Exposing or referencing **Holder Account** names anywhere on storefront pages.
- Converting VND to USD or USD to VND via FX rates, or summing them into a single total.
- Hardcoding hex color values inside `.tsx` files.

---

## 15. Pre-Delivery Checklist

- [ ] No emojis in `src/` or `messages/` (only `lucide-react` SVG icons).
- [ ] No hardcoded hex values in `src/components/` or `src/app/` (excluding `globals.css` and mock fixture `artPalette`).
- [ ] All WCAG AA contrast checks (`>= 4.5:1` text, `>= 3.0:1` UI/ring) pass in both Dark and Light modes.
- [ ] `axe-core` automated checks pass with 0 violations on tested components.
- [ ] Verified at `375px`, `768px`, and `1440px` in Dark & Light modes and `en` & `vi` locales with zero horizontal overflow.
- [ ] All icon-only buttons have `aria-label`; decorative icons have `aria-hidden="true"`.
- [ ] `prefers-reduced-motion` is respected globally.
- [ ] `corepack pnpm typecheck`, `corepack pnpm test:unit`, `corepack pnpm test:ui`, and `corepack pnpm build` all succeed.
