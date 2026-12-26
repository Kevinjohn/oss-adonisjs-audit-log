# Contributing

Use Node.js 24 (24.11.1 or later) and pnpm 11.29.1. Install dependencies with `pnpm install --frozen-lockfile`.

## Repository scripts

| Script                    | Purpose                                                                                 |
| ------------------------- | --------------------------------------------------------------------------------------- |
| `pnpm format:check`       | Checks Prettier formatting on tracked files                                             |
| `pnpm lint`               | Runs ESLint with `--max-warnings 0`                                                     |
| `pnpm typecheck`          | Runs TypeScript (`tsc --noEmit`)                                                        |
| `pnpm quick:test`         | Runs the Japa test suite without coverage                                               |
| `pnpm test`               | Runs lint + Japa suite with `c8` coverage thresholds                                    |
| `pnpm test:pg`            | Runs the Japa suite against a managed local PostgreSQL 16 cluster (`bin/pg.sh`)         |
| `pnpm build`              | Builds ESM output, `.d.ts` declarations, stubs, and Ace command index                   |
| `pnpm test:built-exports` | Builds and verifies every public export, declaration, and packed archive file           |
| `pnpm test:consumer`      | Packs `.tgz` and runs isolated consumer tests across `floor \| latest` × `sqlite \| pg` |
| `pnpm docs:build`         | Generates TypeDoc API reference and builds the Astro Starlight site                     |
| `pnpm docs:preview`       | Serves the built site locally with search enabled.                                      |
| `pnpm docs:check`         | Verifies generated docs and checks for broken relative links                            |
| `pnpm check`              | Runs formatting, lint, typecheck and the covered SQLite suite                           |
| `pnpm check:changed`      | Runs repository quality checks (`--static` for format, lint, typecheck only)            |

## PostgreSQL 16 tests

`pnpm test:pg` uses `bin/pg.sh` to start a disposable loopback PostgreSQL 16 cluster on `127.0.0.1:55437`, run the full Japa suite, and stop it cleanly. Override `DB_PORT` for concurrent runs. To target an external PostgreSQL 16 instance, set `DB_CLIENT=pg` along with `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_DATABASE`.

For `pnpm test:consumer --profile=floor|latest|all --database=sqlite|pg|all`, set `CONSUMER_PG_EXTERNAL=1` when targeting an external PostgreSQL 16 server (such as CI).
