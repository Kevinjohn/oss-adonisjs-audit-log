# Changelog

All notable changes to `@kevinjohn/adonisjs-audit-log` are documented in this file.

## 0.2.7 - 2026-12-31

### Changed

- Document how to verify audit records in the package and in a consuming application.

## 0.2.6 - 2026-12-27

- Move the guides and generated API reference to Astro Starlight. The documentation build checks
  local links, assets and heading anchors in the downloadable site. The published code
  is unchanged.

## 0.2.5 - 2026-12-26

- Extend the tests for actor metadata and rollback inside the caller's transaction. The published code is unchanged.

## 0.2.4 - 2026-12-24

- Require Node.js 24.11.1 or later.
- State the exact Node.js floor in the contributor guide.
- Stop shipping `SECURITY.md` in the archive. The security policy is now at `.github/SECURITY.md` in the repository.

## 0.2.3 - 2026-12-17

### Tooling

- Align local checks and development dependencies, pin the suite verifier, and verify packed build outputs and consumer compatibility when build configuration changes.
- Limit declaration output to package sources.

### Documentation

- Refresh the user-story catalogue with the package behavior available in this release.

## 0.2.2 - 2026-12-13

### Documentation

- Updated `README.md` and `docs/guide/suite-integration.md` so `config/*.ts` hook examples use dynamic `await import('@kevinjohn/adonisjs-audit-log/services/main')` to avoid an AdonisJS 7 `app.init()` / `app.booted()` boot deadlock.
- Linked the runnable [Starter Examples Audit Log cookbook](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/blob/main/docs/cookbook/audit-log.md) covering API, Hypermedia, Inertia React, and Inertia Vue.

## 0.2.1 - 2026-12-12

### Fixed

- Added the `admission.invitation_granted` variant to `AdmissionNotificationLike` and `fromAdmissionNotification` so `@kevinjohn/adonisjs-account-admission` `onEvent` callbacks type-check directly without narrowing.

## 0.2.0 - 2026-12-12

### Added

- Chronological ordering option `order: 'asc' | 'desc'` (default `'desc'`) on `AuditLog.list()`, with cursor direction encoding and mismatch rejection (`E_AUDIT_INVALID_CURSOR`) while staying backwards-compatible with `v0.1.0` cursors.
- `AuditLog.iterate(options)` returning an `AsyncGenerator<AuditEventRecord>` backed by bounded keyset pagination (`batchSize`, optional `limit`, and eager option validation).
- `node ace audit-log:export` Ace command for streaming filtered audit events as newline-delimited JSON (NDJSON) to stdout or `--output=<path>` (defaulting to `--order=asc`).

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
