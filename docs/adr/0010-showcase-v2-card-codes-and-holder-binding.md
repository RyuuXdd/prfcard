# Showcase v2: Sequential Card Codes, Portrait Catalog Layout, Modal Editing, and Card-Bound Holders

**Status**: Accepted (Amends ADR-0003, ADR-0008, ADR-0009)

We refine **prfcard** Showcase UX and Seller workflows to match real Profile Card dimensions (`1821 × 2685`), simplify catalog browsing with clear In-Stock vs. Out-of-Stock separation, eliminate manual card title entry via sequential codes (`XDD-001`), and unify Server/Stock/Holder management inside the Profile Card modal form.

## Decisions Adopted

1. **Sequential Non-Reusable Card Codes (`XDD-001`)**:
   - `ProfileCard` carries an auto-incrementing PostgreSQL integer column `codeNumber Int @unique @default(autoincrement())`.
   - `title` is auto-generated as `XDD-${String(codeNumber).padStart(3, "0")}` (expanding to `XDD-1000` past `999`) and `slug` as `xdd-${String(codeNumber).padStart(3, "0")}`. Codes are immutable and never reused after deletion so Discord references remain unambiguous.
2. **Portrait Preview Ratio (`1821 × 2685`) & Two-Section Public Showcase**:
   - Card previews use `aspect-[1821/2685]` with tighter responsive multi-column grids (`2 → 3 → 4 → 5` columns).
   - Homepage displays **In-Stock** cards on top and **Out-of-Stock** cards below with subtle desaturation and an `Out of Stock` badge (Option B1).
   - Dropdown toolbar supports `Search`, `Stock Status` (`All`, `In Stock`, `Out of Stock`), `Game Server`, `Tag`, and `Sort`. Combining `Server = X` with `Stock = Out of Stock` filters cards where `serverStock[X] === 0`.
   - Homepage includes a concise attribution line crediting **RyuuXdd** as the manual designer of all Profile Cards.
   - Out-of-stock card detail pages remain browsable and switch their primary CTA to **`Request Refill`** on Discord.
3. **Hidden Seller Portal Link**:
   - Remove the `Seller Backoffice` link from public header navigation (desktop & mobile). Seller accesses `/seller` directly via URL; `/seller` and `/seller/login` carry `robots: noindex, nofollow`.
4. **Unified Seller Card Modal (Create, Edit & Refill at Current Scroll Position)**:
   - Seller `Profile Cards` uses the same portrait multi-column grid and dropdown filters (including In-Stock / Out-of-Stock).
   - Clicking **`+ New Profile Card`**, **`Edit`**, or **`Refill (3)`** opens a centered Dialog modal right over the viewport without losing scroll position.
   - Clicking **`Refill (3)`** opens the Edit modal with existing server allocations pre-set to `3` while allowing adjustments to servers, holders, stock, and prices.
   - Inline **`+`** Tag creator lets the Seller add multiple consecutive tags (`Enter` to add, duplicate detection with warning, `×` to discard draft tags before saving).
   - Game Server toggles inside the Card modal reveal stock steppers (`0–3`, default `3`) and Holder Account selectors/inline creators supporting multiple holders per card (across servers and optionally within a server).
5. **Card-Bound Holder Accounts (Max 10 Cards, Derived Stock Status, Cascade Cleanup)**:
   - Standalone Holder Account creation and standalone Stock tables are removed; the tab becomes **`Holders`**.
   - Every `HolderAccount` holds at most **10 active `CardInstance`s**.
   - `HolderAccount` status is **In-Stock** if at least 1 attached card has `remainingGifts > 0`, and **Out-of-Stock** only when all attached cards are `0` (displaying exact `inStock / total` counts).
   - Hard-deleting a `ProfileCard` (with confirmation) permanently removes its watermarked preview image, private uncropped original image, and `CardInstance`s, and automatically deletes any linked `HolderAccount` left with `0` attached cards.
6. **Non-Destructive Preview Cropping from Private Originals**:
   - Each `ProfileCard` optionally stores a private `originalImageKey` under `originals/<uuid>.webp` (unreachable via public `/api/media/[...key]`, which only serves `cards/`).
   - Only the authenticated Owner can fetch the uncropped original via `GET /api/seller/cards/[id]/original-image` (`Cache-Control: private, no-store`), so every subsequent crop in Create/Edit re-crops directly from the original upload rather than re-cropping or double-watermarking a previously cropped preview.
