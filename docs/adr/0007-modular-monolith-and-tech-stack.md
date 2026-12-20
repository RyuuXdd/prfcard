# Modular Monolith Architecture and Core Technology Stack

We build `prfcard` as a TypeScript (strict mode) Modular Monolith using Next.js App Router (Node.js runtime, `pnpm`), PostgreSQL with Prisma ORM 7 (pinned for Better Auth adapter compatibility; do not upgrade to Prisma 8 without verifying compatibility), Better Auth with database-backed sessions, Tailwind CSS + shadcn/ui (guided by UI UX Pro Max), `next-intl` (EN default, VI), Zod validation, Vitest + real PostgreSQL + Playwright testing, Docker Compose for local PostgreSQL, GitHub Actions CI, and Vercel + managed PostgreSQL for production.

A Modular Monolith keeps deployment and development velocity high for a single-seller storefront while guaranteeing true PostgreSQL ACID transactions for atomic 15-minute `Stock Reservations` and webhook idempotency. Keeping domain business logic independent of Next.js Route Handlers and React components—with Route Handlers acting purely as HTTP adapters, an explicit infrastructure boundary for database access, an injected `Clock` abstraction, and ports/fakes for Email, Discord, and Storage—ensures fast, deterministic integration tests against real PostgreSQL without mocking the database.

## Considered Options

- **Separate backend API service / microservices**: Adds deployment, contract-sync, and operational overhead unnecessary for a single-seller storefront.
- **Coupling domain logic directly inside Next.js Route Handlers / Server Actions**: Faster initially, but makes time-dependent reservation logic and external side effects hard to test cleanly.
- **Unpinned latest ORM upgrades (e.g., Prisma 8)**: Risks breaking the Better Auth Prisma adapter before compatibility is verified.

## Consequences

- Domain services must never call the system clock directly (`Date.now()` / `new Date()`) and must accept time through a controllable `Clock` interface.
- External I/O (Email, Discord Webhook, Image Storage) must sit behind port interfaces with in-memory fakes for tests; database tests must run against real PostgreSQL rather than mocks.
- Public seller registration is disabled; the sole `Seller` account is provisioned via a secure bootstrap process.
- Dependency manifests and lockfiles must pin mutually compatible versions of Next.js, Prisma ORM 7, and Better Auth + its Prisma adapter.
- Production hosting, storage, and Private Backoffice security architecture are amended by [ADR-0011](0011-private-backoffice-security-and-deployment.md) (Netlify + Neon PostgreSQL + Cloudflare R2 + Cloudflare DNS/WAF/Access instead of Vercel Hobby).
