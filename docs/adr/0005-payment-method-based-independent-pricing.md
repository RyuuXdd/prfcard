# Payment-Method-Based Independent Pricing

> **Status**: Amended by [ADR-0009](./0009-showcase-scope-reduction.md) (independent fixed USD and VND reference prices are retained; storefront label changed from `VietQR` to `VND` and order snapshots/revenue reporting are removed).

Each `Profile Card` stores two independent fixed selling prices—USD (labeled `International`) and VND (labeled `VietQR`)—determined strictly by payment method rather than UI language or exchange-rate conversion.

Because the storefront defaults to English for a global audience while domestic buyers pay via VietQR in VND and international buyers pay via Discord-arranged methods (e.g., Wise, SWIFT Transfer) in USD, coupling currency to UI locale or converting a single base price via FX rates creates misleading prices and foreign-exchange drift. Displaying both fixed prices simultaneously (USD prominently, VND on a secondary line, without `≈`) makes total cost transparent regardless of the chosen UI language.

## Considered Options

- **Single base price with live FX conversion (`≈`)**: Simpler catalog input, but introduces FX drift, awkward rounded amounts, and disputes over the displayed estimate versus actual amount paid.
- **Locale-coupled currency (EN → USD, VI → VND)**: Breaks for Vietnamese buyers browsing in English or overseas buyers browsing in Vietnamese.

## Consequences

- Each `Profile Card` maintains independent `priceUsd` and `priceVnd` fields; both are displayed on catalog grids and detail views.
- `Order` records snapshot the agreed unit price and currency at creation time so future catalog price edits never mutate historical orders.
- Revenue reporting must support multi-currency totals (e.g., broken down by currency rather than blindly summing VND and USD).
