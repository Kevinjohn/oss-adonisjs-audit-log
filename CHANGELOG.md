# Changelog

All notable changes to `@kevinjohn/adonisjs-audit-log` are documented in this file.

## [Unreleased]

### Added

- Initial `v0.1.0` implementation of `@kevinjohn/adonisjs-audit-log`:
  - `AuditLog` service with transactional `record`, `recordMany`, keyset-paginated `list`, and batched `prune`.
  - Dual-identity envelope supporting `actor`, `effectiveActor`, Masquerade mode/access/incarnation fields, `scope`, `subject`, `outcome`, `operationId`, and `requestId`.
  - Synchronous pre-SQL validation, recursive sensitive-key redaction, depth caps, and UTF-8 byte caps.
  - Portable SQLite and PostgreSQL 16 schema helper (`createAuditEventsTableV1`) with partial unique index for idempotent `operationId` retries.
  - `node ace configure @kevinjohn/adonisjs-audit-log` hook, `AuditLogProvider`, `services/main`, and `audit-log:prune` Ace command.
  - Zero-coupling structural adapters (`./adapters`) for `account-kit`, `access-control`, `masquerade`, `account-admission`, and `confirm-action-with-password`.
  - In-memory test fake helper (`./testing`).
  - Full SQLite, PostgreSQL 16, built-exports, packed-consumer (`floor|latest × sqlite|pg`), and VitePress/TypeDoc documentation verification.
