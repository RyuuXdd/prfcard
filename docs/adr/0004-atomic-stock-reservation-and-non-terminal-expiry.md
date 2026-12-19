# Atomic Stock Reservation and Non-Terminal Order Expiry

> **Status**: Superseded by [ADR-0009](./0009-showcase-scope-reduction.md) (`StockReservation`, `Order`, and `PaymentReview` removed).

Checkout places a 15-minute atomic `Stock Reservation` on each allocated `Card Instance` slot, and `Expired` is treated as a non-terminal `Order` state so late-arriving VietQR webhooks are either automatically recovered (if paid on time and stock is still free) or routed to `Payment Review` rather than dropped.

Because each `Card Instance` holds at most 3 gifts and VietQR is a push-based bank transfer that the storefront cannot revoke once a QR code has been shown, three competing failure modes exist: concurrent buyers overselling the last copy, bank webhooks arriving slightly after the 15-minute expiry job even though the buyer paid on time, and buyers transferring money after the window expires. Atomic 15-minute reservations prevent concurrent overselling, while keeping `Expired` non-terminal lets the system inspect `transactionDate` to auto-recover genuinely on-time payments when stock is still free, and route true late transfers, amount mismatches, or stock conflicts to `Payment Review`.

## Considered Options

- **No reservation (first paid wins)**: Simpler checkout without expiry jobs, but causes frequent overselling when `Server Stock` is 1.
- **Treating `Expired` as terminal (ignoring late webhooks)**: Simpler state machine, but silently loses track of real money transferred via VietQR.
- **Routing all post-expiry webhooks unconditionally to `Payment Review`**: Safer against races, but forces buyers who actually paid within the 15-minute window to wait for manual seller intervention even when stock is still available.

## Consequences

- Checkout must acquire reservations atomically so competing buyers immediately see `Out of Stock / Temporarily Unavailable` once all slots are held.
- A background expiry mechanism (or lazy expiry check on read/write) must release unpaid reservations after 15 minutes.
- Webhook processing must enforce idempotency via unique transaction ID and evaluate `transactionDate`:
  - If `transactionDate <= expiresAt`, the transfer amount matches, and the required stock can still be atomically acquired, automatically recover the `Expired` order to `Paid` and begin fulfillment.
  - Otherwise (transfer made after expiry, amount mismatch, or stock already taken by another buyer), route the order to `Payment Review` for the `Seller` to either fulfill (e.g., after a `Refill`) or issue a manual refund with a `Refund Record` (`Refunded`).
