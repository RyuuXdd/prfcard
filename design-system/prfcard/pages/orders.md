# Page Override: Order Lookup & VietQR Payment (`/[locale]/orders`, `/[locale]/orders/[trackingToken]`)

> Inherits all tokens, typography, icons, and accessibility rules from [`MASTER.md`](../MASTER.md).

## Layout Structure
1. **Order Lookup (`/[locale]/orders`):**
   - `PageShell` (`maxWidth="4xl"` + `SiteFooter`).
   - Top Buyer Account banner linking to `/account/orders` (signed in) or `/account/login` & `/account/register` (guest).
   - Lookup form (`Order Code` + `Contact Email`, `h-11` inputs, `role="alert"` errors).
2. **Order Tracking & VietQR Payment (`/[locale]/orders/[trackingToken]`):**
   - Status header with semantic `StatusBadge` (`Pending Payment`, `Paid`, `Expired`, `Payment Review`, `Cancelled`, `Fulfilled`).
   - **VietQR Panel (when `PENDING_PAYMENT`):**
     - High-contrast **white QR quiet zone** (`rounded-xl bg-white p-3`) so bank apps scan reliably in Dark & Light modes.
     - Exact transfer amount (`tabular-nums`), copyable payment memo (`data-testid="vietqr-memo"`), and live 15-minute **Stock Reservation** countdown (`tabular-nums`).
   - **Post-Payment Holder Account Reveal & Buyer IGN Editing:**
     - Per-**Order Item** card showing **Game Server**, **Holder Account** IGN (post-payment only), self-service **Buyer IGN** inline editor, and **In-Game Gift** status (`StatusBadge`).
     - Refund & cancellation status alerts using semantic `warning` / `destructive` / `success` tokens.

## Required States
- **Loading (`loading.tsx`):** `FormPageLoadingSkeleton` inside `PageShell`.
- **Error / Not Found:** `ErrorState` / `not-found.tsx`.
