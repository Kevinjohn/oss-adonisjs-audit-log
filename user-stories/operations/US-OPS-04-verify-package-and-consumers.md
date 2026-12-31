# US-OPS-04 — Verify the package and installed consumers

As a package maintainer, I want to run the repository and packed-consumer checks so that I can verify the package's public API in supported host profiles.

**Status:** Operator
**Access:** Package maintainer with the Node.js 24 and pnpm toolchain; PostgreSQL 16 is needed for the PostgreSQL consumer profile.
**Entry:** Run `pnpm check`, then `pnpm test:consumer` from the repository root.
**Documentation:** [Contributor checks](../../.github/CONTRIBUTING.md), [package scripts](../../package.json).
**Source:** [Package scripts](../../package.json), [Japa test runner](../../bin/test.ts), [consumer CLI](../../bin/test_consumer.ts).
**Coverage:** [Test runner specifications](../../tests/tooling/test_runner.spec.ts), [consumer archive specifications](../../tests/tooling/consumer_archive.spec.ts).

## Acceptance criteria

- `pnpm check` runs formatting, type checking and the covered test suite; `pnpm test` also runs lint before Japa and enforces coverage thresholds.
- `pnpm test:consumer` tests the packed package in isolated consumer apps across floor/latest peer profiles and SQLite/PostgreSQL. `--profile=floor|latest|all` and `--database=sqlite|pg|all` select the matrix.
- The package test runner fails when no tests execute or any are skipped or pending, even if Japa would otherwise exit successfully. Failed tests and regressions also fail the run.
- A passing result establishes only the selected source and profiles that ran. A skipped peer or database profile is not consumer evidence.

## User flow

```mermaid
flowchart TD
    A["Run pnpm check or pnpm test:consumer"] --> B["Review repository and selected consumer checks"]
    B --> C{"All selected checks pass?"}
    C -->|No| D["Read the failing step and correct or retry"]
    C -->|Yes| E["Use results for the selected peer and database profiles"]
```

## Code flow

Scope: package test enforcement and packed-consumer handoff; this story does not claim that a command was run.

```mermaid
flowchart TD
    A["pnpm check or test:consumer"] --> B{"Which verification command?"}
    B -->|check| C["Package check runs format, type, lint and Japa"]
    C --> D["bin/test.ts rejects zero executed tests, skipped tests and TODOs"]
    B -->|test:consumer| E["bin/test_consumer.ts selects peer profiles and databases"]
    D --> F{"Selected command succeeds?"}
    E --> F
    F -->|No| G["Return nonzero with the failing step"]
    F -->|Yes| H["Report selected package verification result"]
```

**Code references:** [Package scripts](../../package.json), [Japa test runner](../../bin/test.ts), [consumer CLI](../../bin/test_consumer.ts), [runner tests](../../tests/tooling/test_runner.spec.ts), [contributor checks](../../.github/CONTRIBUTING.md).
