# AdonisJS Audit Log

Explicit, transactional security and domain audit logging for AdonisJS 7 and Lucid on SQLite and PostgreSQL 16.

- [Getting Started](guide/getting-started.md) — install, configure, migrate, and record your first event.
- [Suite Integration](guide/suite-integration.md) — wire `account-kit`, `access-control`, `masquerade`, `account-admission`, and `confirm-action-with-password`.
- [Querying, Exporting & Pruning](guide/pruning-and-querying.md) — keyset pagination (`asc`/`desc`), bounded `iterate()`, `audit-log:export` NDJSON CLI, and batched retention pruning.
- [Security & Redaction](guide/security-and-redaction.md) — built-in secret scrubbing, custom redactors, bounds, and GDPR guidance.
- [Schema & Operations](guide/schema-and-operations.md) — table layout, indexes, PostgreSQL `COLLATE "C"`, and scheduled pruning.
- [API Reference](reference/README.md) — exported subpaths, error codes, and generated TypeDoc reference.
