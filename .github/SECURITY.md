# Security Policy

## Reporting a vulnerability

Please do not open a public GitHub issue for security vulnerabilities. Report them privately via GitHub Security Advisories on `Kevinjohn/oss-adonisjs-audit-log`.

## Security boundaries

- `@kevinjohn/adonisjs-audit-log` validates, recursively scrubs sensitive key substrings, and enforces depth and UTF-8 byte limits synchronously before executing SQL.
- The `audit_events` table intentionally carries no foreign keys so deleting accounts or scopes never cascades away historical audit records.
- This package does not automatically capture HTTP request bodies or raw error stacks; callers supply structured metadata explicitly.
- Cryptographic hash chaining / tamper-evident verification is an explicit non-goal for `v0.1.0` and is deferred to a future minor release.
