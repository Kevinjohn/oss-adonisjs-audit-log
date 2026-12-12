# Changelog

All notable changes to `@kevinjohn/adonisjs-audit-log` are documented in this file.

## 0.1.0 - 2026-12-12

### Added

- `AuditLog` service with transactional `record`, atomic `recordMany`, keyset-paginated `list` (`recorded_at DESC, id DESC`), and bounded-batch `prune` (using `FOR UPDATE SKIP LOCKED` on PostgreSQL 16).
- Dual-identity envelope supporting `actor`, `effectiveActor`, Masquerade mode/access (`view` | `edit`) and incarnation fields, `scope`, `subject`, `outcome`, `operationId`, and `requestId`.
- Synchronous pre-SQL validation, separator-normalised recursive sensitive-key redaction, nesting depth caps, and UTF-8 byte caps.
- Portable SQLite and PostgreSQL 16 schema helper (`createAuditEventsTableV1`) with `text collate "C"` on `recorded_at` and `action`, 6 composite indexes, zero foreign keys, and a partial unique index for idempotent `operationId` retries.
- `node ace configure @kevinjohn/adonisjs-audit-log` hook, `AuditLogProvider`, `services/main`, and `audit-log:prune` Ace command.
- Zero-coupling structural adapters (`./adapters`) for `account-kit`, `access-control`, `masquerade`, `account-admission`, and `confirm-action-with-password`.
- In-memory test fake helper (`./testing`) with `recorded`, `assertRecorded`, `assertNotRecorded`, and `using` (`Symbol.dispose`) support.
- SQLite, PostgreSQL 16, built-exports, 4-way packed-consumer (`floor|latest × sqlite|pg`), and VitePress + strict TypeDoc documentation verification.
