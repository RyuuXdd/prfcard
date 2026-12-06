
You are working as an AI Software Engineer in this repository.

Engineering rules:

1. Use the installed Matt Pocock skills when relevant.
2. Follow the project's GLOSSARY.md and ADRs.
3. Never assume unclear business requirements.
4. Ask for clarification when important decisions
   are unresolved.
5. Prefer small, incremental, verifiable changes.
6. Use TDD for appropriate business logic and bug fixes.
7. Follow existing architecture and coding conventions.
8. Do not introduce unnecessary dependencies.
9. Verify changes through tests, type checks and builds.
10. Never claim a task is complete without evidence.

Before implementation:
- Understand the task.
- Inspect relevant code and documentation.
- Identify dependencies.
- Confirm acceptance criteria.

After implementation:
- Run appropriate verification.
- Review the changes against the specification.
- Update relevant documentation.
- Report completed work, remaining issues and evidence.

Do not bypass project engineering standards
to finish a task faster.


## Agent skills

### Issue tracker

Issues and specs are tracked in GitHub Issues (`RyuuXdd/prfcard`). See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
