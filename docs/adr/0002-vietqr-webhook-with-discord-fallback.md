# VietQR Webhook Payments with Discord Fallback for International Buyers

> **Status**: Superseded by [ADR-0009](./0009-showcase-scope-reduction.md) (online VietQR checkout and webhooks removed; all inquiries route to Discord).

Automated online checkout supports domestic VietQR bank transfers (VND) verified automatically via webhook, while international buyers arrange alternative payment methods directly with the seller via Discord DM.

Supporting VietQR with webhook verification covers domestic Vietnamese buyers with minimal friction and no manual transfer checking, allowing immediate post-payment disclosure of the `Holder Account` IGN. International payment gateways (such as PayPal) are deliberately excluded from automated checkout to avoid cross-border gateway complexity, fees, and dispute overhead for an individual seller.

## Considered Options

- **Dual automated rails (VietQR + PayPal)**: We initially considered integrating PayPal for international buyers, and dropped it because handling international orders directly via Discord DM avoids PayPal integration/dispute overhead while keeping automated checkout focused on VietQR.
- **Manual VietQR confirmation**: Zero webhook integration, but forces the seller to manually inspect bank transfers before revealing the `Holder Account`.

## Consequences

- Raw VietQR bank transfers do not emit webhooks natively, so domestic payment verification requires a bank-transfer webhook provider/aggregator (specific vendor deferred to technical design).
- Automated checkout settles in VND via VietQR; international buyers contact the seller on Discord and are recorded via `Manual Orders` (see ADR-0006).
