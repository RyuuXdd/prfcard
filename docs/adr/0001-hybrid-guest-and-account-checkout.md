# Hybrid Guest and Account Checkout

> **Status**: Superseded by [ADR-0009](./0009-showcase-scope-reduction.md) (online checkout and Buyer accounts removed).

We support both unauthenticated guest checkout and optional user accounts, including guest-to-user account conversion, rather than requiring registration before purchase.

Requiring an account adds friction that works against the core goal of fast checkout without back-and-forth messaging, while supporting only guest checkout leaves repeat buyers without a unified order history. Because guest orders exist without a user identity, orders must allow nullable account ownership and expose status via an order tracking link or email-and-code lookup, while supporting later claiming when a guest creates an account.

## Considered Options

- **Account-required checkout**: Simpler ownership and access control, but adds signup friction for one-time buyers.
- **Guest-only checkout**: Minimal auth complexity, but repeat buyers lose consolidated order history and must manage individual tracking links.

## Consequences

- `Order` cannot enforce a required `userId`; access control must handle both authenticated sessions and scoped guest tracking tokens/lookups.
- Guest checkout requires an email address to deliver the `Order Tracking Link`, send delivery/friend-request notifications, and anchor account conversion.
- Guest-to-user conversion automatically links all past guest `Orders` matching a newly registered user's **verified** email address, preventing unverified parties from hijacking another guest's orders.
