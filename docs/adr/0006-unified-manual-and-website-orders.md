# Unified Order and Reservation Model for Manual Sales Channels

> **Status**: Superseded by [ADR-0009](./0009-showcase-scope-reduction.md) (`Order`, `ManualOrder`, and `StockReservation` removed).

Off-site sales (such as international purchases arranged over Discord DM) are recorded as `Manual Orders` inside the same `Order` and `Stock Reservation` model—tagged by `Sales Channel` (`WEBSITE`, `DISCORD`, `OTHER`)—rather than via ad-hoc manual stock adjustments.

If Discord sales only decremented `Card Instance` stock manually, the seller would lose atomic hold protection while waiting for international transfers (e.g., Wise / SWIFT Transfer), lose unified fulfillment tracking, and fragment revenue reports. Routing `Manual Orders` through the same 15-minute `Stock Reservation` engine (with optional manual reservation extension) and requiring an explicit `Paid` confirmation step preserves inventory integrity and auditability across all channels.

## Considered Options

- **Manual stock decrement only**: Simpler admin UI, but lacks reservation holds during payment, loses per-buyer fulfillment tracking, and excludes international sales from revenue reports.
- **Auto-marking `Manual Orders` as `Paid` on creation**: Faster for already-paid deals, but makes it impossible to reserve stock while awaiting an international transfer and risks accidental premature payment recording.

## Consequences

- `Order` carries a `Sales Channel` (`WEBSITE`, `DISCORD`, `OTHER`), explicit `Currency`, and supports off-site buyer metadata (`Buyer Name`, `Discord ID`, negotiated `Unit Price`, `Payment Method`) where website checkout fields like `Email` may be optional.
- `Manual Orders` always start in `Pending Payment` and require an explicit seller action to transition to `Paid`.
- The reservation subsystem must support seller-initiated TTL extensions for `Manual Orders`.
