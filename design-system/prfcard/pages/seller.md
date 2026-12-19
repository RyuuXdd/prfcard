# Page Override: Seller Backoffice (`/[locale]/seller`, `/[locale]/seller/login`)

> Inherits all tokens, typography, icons, and accessibility rules from [`MASTER.md`](../MASTER.md).

## Layout Structure
1. **Seller Login (`/[locale]/seller/login`):**
   - `PageShell` (`maxWidth="md"`, `showFooter={false}`).
   - Centered login card with `Shield` icon (`text-highlight`), `h-11` email/password inputs, `role="alert"` errors, and back link.
2. **Seller Workspace (`/[locale]/seller`):**
   - `PageShell` (`maxWidth="5xl"`, `showFooter={false}`).
   - Workspace header (`Seller Backoffice`, Seller identity card, `SellerSignOutButton`).
   - Responsive horizontally scrollable tab bar (`overflow-x-auto`, `min-h-11` tab triggers with unread notification badge) covering all 7 modules:
     1. **Profile Cards & Tags** (`SellerCatalogManager`)
     2. **Holder Accounts & Card Instances / Refills** (`SellerInventoryManager`)
     3. **Orders & In-Game Gift Fulfillment** (`SellerOrdersManager`)
     4. **Manual Orders (`DISCORD` / `OTHER`)** (`SellerManualOrderForm`)
     5. **Payment Review** (`SellerPaymentReviewManager`)
     6. **Notifications** (`SellerNotificationCenter`)
     7. **Revenue Reporting** (`SellerRevenueDashboard` — VND and USD totals strictly separated, `overflow-x-auto` breakdown tables, `tabular-nums`)

## Token & Table Discipline
- Replace all dark-only Tailwind hues (`emerald-*`, `amber-*`, `sky-*`, `rose-*`) and legacy `text-secondary` with `StatusBadge` and semantic tokens (`success`, `warning`, `highlight`, `destructive`, `primary`) so every badge and table cell passes contrast in both Dark & Light modes.
- Standardize `<select>` controls to `h-11 rounded-lg border border-input bg-background px-3 text-sm text-foreground`.
- Wrap all tables in `overflow-x-auto` containers and use `EmptyState` for empty lists.
