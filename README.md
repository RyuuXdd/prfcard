# prfcard

A single-Seller storefront for purchasing pre-made *Epic Seven* **Profile Cards** delivered directly via **In-Game Gift**.

## Stack (UI Phase)

- **Framework:** Next.js App Router (TypeScript strict mode)
- **Styling & UI:** Tailwind CSS v4 + `shadcn/ui` + `lucide-react` + `next-themes`
- **Localization:** `next-intl` (`en` default, `vi`)
- **Validation:** `zod`
- **Testing:** Vitest + Testing Library + `axe-core`

## Commands

Use `corepack pnpm` (with `packageManager` pinned in `package.json`):

```powershell
corepack pnpm dev        # Start local dev server
corepack pnpm lint       # Run ESLint
corepack pnpm typecheck  # Run TypeScript compiler check
corepack pnpm test       # Run Vitest unit & component tests
corepack pnpm build      # Build production bundle
```

## Documentation

- [Design System Master](design-system/prfcard/MASTER.md)
- [UI/UX Project Analysis](docs/ui-ux/analysis.md)
- [Domain Glossary](GLOSSARY.md)
- [Architecture Decision Records](docs/adr/)
