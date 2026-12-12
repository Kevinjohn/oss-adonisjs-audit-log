# Architecture Decisions

## 1. Explicit recording over automatic Lucid model observers

Audit entries are written explicitly via `auditLog.record(...)` and `auditLog.recordMany(...)` rather than implicit ORM lifecycle hooks or automatic column diffing. Explicit recording keeps transaction boundaries visible, prevents accidental leakage of sensitive model attributes, and maps directly onto the hooks already exposed by the `oss-adonisjs-*` suite.

## 2. Suite-first scope under the `@kevinjohn/adonisjs-audit-log` name

The package is designed first for the `oss-adonisjs-*` suite (`account-kit`, `access-control`, `masquerade`, `account-admission`, `confirm-action-with-password`, `lucid-soft-delete`, `origin-guard`, `sqlite-backup`) and host apps built on it, while keeping the core standalone so any AdonisJS 7 + Lucid application can adopt it without renaming the package later.

## 3. Zero runtime peer coupling to sibling suite packages

`@kevinjohn/adonisjs-audit-log/adapters` uses structural TypeScript interfaces rather than importing sibling `@kevinjohn/adonisjs-*` packages at runtime. This prevents circular release-train version pins when sibling packages publish patch releases.

## 4. No foreign keys and opaque text identifiers on `audit_events`

`audit_events` intentionally defines no foreign keys and stores `actor_id`, `effective_actor_id`, `scope_id`, and `subject_id` as bounded opaque text. Deleting users or teams never cascades away historical audit records, non-user actors (`operator`, `system`, `anonymous`) are represented cleanly via `actor_kind`, and host apps using either integer or UUID primary keys work identically.

## 5. Pre-SQL validation and `ON CONFLICT DO NOTHING` idempotency

All event validation, redaction, depth checks, and UTF-8 byte checks run synchronously before any SQL executes, and duplicate `(source, operation_id, action)` writes use a partial unique index with `ON CONFLICT DO NOTHING`. This keeps `account-kit`'s retryable SQLite transactions idempotent and prevents PostgreSQL `25P02` aborted-transaction cascades.

## 6. Deferred to future releases (`v0.3.0+`)

- Cryptographic hash chaining and `audit-log:verify` tamper-evidence checks.
- MySQL test matrix (current releases target SQLite and PostgreSQL 16 only).
- Multi-sink external shippers or built-in admin UI components.

## Departures

None.
