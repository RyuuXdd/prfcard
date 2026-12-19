# Per-Holder Card Instance Inventory

> **Status**: Amended by [ADR-0009](./0009-showcase-scope-reduction.md) (`HolderAccount` and `CardInstance` are retained for per-server showcase stock tracking, with `OrderItem` and `StockReservation` relations removed).

Inventory is modeled at the `Card Instance` level—bound to a `(Profile Card, Game Server, Holder Account)` tuple with a maximum of 3 gift copies—rather than as a single stock counter per `(Profile Card, Game Server)`.

Because the seller may maintain multiple `Holder Accounts` on the same `Game Server` and even hold copies of the same `Profile Card` across different accounts on that server, a flat per-server counter cannot tell the storefront which `Holder Account` IGN to reveal to a buyer after payment. Modeling each in-game card creation as a `Card Instance` lets the storefront compute `Server Stock` as the sum across active instances while binding each `Order Item` to an exact `Holder Account`.

## Considered Options

- **Flat stock per `(Profile Card, Game Server)`**: Simpler schema, but breaks as soon as two `Holder Accounts` on the same server hold copies of the same card or when a card moves to another account on refill.

## Consequences

- Each `Order Item` is allocated to a specific `Card Instance` so post-payment instructions list the exact `Holder Account` IGN(s) to friend (and allow the seller to proactively send friend requests using the buyer's IGN).
- A single `Order` can span multiple `Game Servers` and `Holder Accounts`, meaning fulfillment progress must be tracked per `Order Item` (and `Buyer IGN` must be captured per server/item in the order).
