# Working on `@kevinjohn/adonisjs-audit-log`

Use Node 24 and pnpm 11.29.1. Follow `oss-adonisjs-code-conventions` (House and AdonisJS package rules) and the decisions in `DECISIONS.md`.

- Keep `src/`, `providers/`, `services/`, and `commands/` free of `process.env`, `console.*`, and bare `throw new Error(...)`.
- Import `configProvider` from `@adonisjs/core` (never `@adonisjs/core/config`) to preserve the `^7.0.0` peer floor.
- Keep `@kevinjohn/adonisjs-audit-log/adapters` free of runtime imports of sibling packages.
- Run the full local verification gate before pushing:
  `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm test:pg && pnpm test:built-exports && pnpm docs:build && pnpm docs:check`
