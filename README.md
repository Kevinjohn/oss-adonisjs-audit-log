# `@kevinjohn/adonisjs-audit-log`

Explicit, transactional security and domain audit logging for AdonisJS 7 and Lucid on SQLite and PostgreSQL 16 — with zero runtime dependencies.

Rolling your own `audit_events` table looks simple until a bad metadata payload aborts a PostgreSQL transaction (`25P02`), an HTTP header leaks an API key into JSON, deleting a user cascades away historical rows, a SQLite retry duplicates an event, or an unbounded `DELETE` locks WAL. `@kevinjohn/adonisjs-audit-log` solves those failure modes up front:

- **Transactional atomicity:** pass `{ client: trx }` so domain mutations and audit rows commit or roll back together, or omit it for denied/failed attempts that must survive rollback.
- **Fail-closed redaction & bounds:** separator-normalised sensitive-key scrubbing (`password`, `x-api-key`, `session-id`, `token`, `cookie`, etc.), plain-JSON validation, depth caps, and UTF-8 byte caps run synchronously before any SQL executes.
- **Dual-identity native:** first-class `actor` and `effectiveActor` fields preserve both the operator and impersonated account when acting on someone's behalf.
- **Idempotent retries:** optional `operationId` backed by a partial unique index makes transaction retries safe via `ON CONFLICT DO NOTHING` (`{ kind: 'duplicate', id: null }`).
- **Deterministic keyset pagination, streaming export & lock-safe pruning:** `(recorded_at, id)` cursors in `'desc'` or `'asc'` order, bounded-memory `auditLog.iterate()` + `audit-log:export` NDJSON CLI, `text collate "C"` indexed prefix search, and bounded `FOR UPDATE SKIP LOCKED` pruning via `audit-log:prune`.
- **Zero-coupling suite adapters:** optional `@kevinjohn/adonisjs-audit-log/adapters` mappers wire directly into `account-kit`, `access-control`, `masquerade`, `account-admission`, and `confirm-action-with-password` with no runtime peer coupling.

## Install

Install the package from GitHub Releases and run AdonisJS configure:

```sh
pnpm add https://github.com/Kevinjohn/oss-adonisjs-audit-log/releases/download/v0.2.5/kevinjohn-adonisjs-audit-log-0.2.5.tgz
node ace configure @kevinjohn/adonisjs-audit-log
node ace migration:run
```

_(If published to a registry, `node ace add @kevinjohn/adonisjs-audit-log` runs the same configure hook.)_

## What `configure` changes

Running `node ace configure @kevinjohn/adonisjs-audit-log` (safe to run twice):

1. Creates `config/audit_log.ts` exporting `defineConfig(...)`.
2. Creates a `database/migrations/*_create_audit_events_table.ts` migration if one is not already present.
3. Registers `@kevinjohn/adonisjs-audit-log/audit_log_provider` and `@kevinjohn/adonisjs-audit-log/commands` in `adonisrc.ts`.

### What is in `audit_events`?

`createAuditEventsTableV1` creates a single table with **no foreign keys** (so deleting users or teams never cascades away audit history):

| Columns                                                                                        | Purpose                                                                                                                                            |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `recorded_at`, `action`, `outcome`, `source`                                             | Ordered identity, UTC ISO-8601 timestamp (`collate "C"` on PG), dotted action (`collate "C"` on PG), outcome (`succeeded` \| `denied` \| `failed`) |
| `operation_id`, `request_id`                                                                   | Idempotent retry key (partial unique index on `(source, operation_id, action) WHERE operation_id IS NOT NULL`) and request correlation             |
| `actor_kind`, `actor_id`, `actor_incarnation`                                                  | Initiating actor (`user` \| `operator` \| `system` \| `anonymous`)                                                                                 |
| `effective_actor_id`, `effective_actor_incarnation`, `masquerade_mode_id`, `masquerade_access` | Impersonated account and masquerade context (`view` \| `edit`)                                                                                     |
| `scope_type`, `scope_id`, `subject_type`, `subject_id`                                         | Tenant/workspace scope and target resource (opaque text IDs — works with integers or UUIDs)                                                        |
| `metadata`                                                                                     | Validated, redacted JSON (SQLite) or JSONB (PostgreSQL)                                                                                            |

Composite indexes cover `(recorded_at, id)`, `scope`, `actor_id`, `effective_actor_id`, `subject`, `action` / `actionPrefix`, and `(source, operation_id, action)`.

## Configuration

`config/audit_log.ts`:

```ts
import { defineConfig } from '@kevinjohn/adonisjs-audit-log'

export default defineConfig({
  // Optional named Lucid connection; defaults to Lucid's default connection.
  connection: undefined,
  // Table name; must match the migration.
  tableName: 'audit_events',
  // Extra case-insensitive, separator-normalised key substrings scrubbed to '[REDACTED]'.
  redactKeys: ['nationalInsurance'],
  // Optional post-scrub custom redaction callback (output is re-validated & re-scrubbed).
  redact: undefined,
  // Metadata limits enforced before any SQL executes.
  maxMetadataDepth: 5,
  maxMetadataBytes: 16_384,
  // Default retention window for `node ace audit-log:prune`.
  defaultRetentionDays: 90,
})
```

## Usage

### Record inside a transaction

```ts
import db from '@adonisjs/lucid/services/db'
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'

await db.transaction(async (trx) => {
  // ...perform domain mutation on trx...
  await auditLog.record(
    {
      action: 'team.settings.updated',
      outcome: 'succeeded',
      source: 'app',
      actor: { kind: 'user', id: user.id },
      scope: { type: 'team', id: team.id },
      subject: { type: 'team', id: team.id },
      requestId: ctx.request.id(),
      metadata: { changedFields: ['name'] },
    },
    { client: trx }
  )
})
```

### Record denied or failed attempts outside a rolled-back transaction

```ts
await auditLog.record({
  action: 'origin.write.rejected',
  outcome: 'denied',
  source: 'origin-guard',
  actor: { kind: 'anonymous' },
  requestId: ctx.request.id(),
  metadata: { method: ctx.request.method() },
})
```

### Wire `oss-adonisjs-*` suite hooks (`./adapters`)

The `@kevinjohn/adonisjs-audit-log/adapters` subpath provides pure structural mappers with zero runtime dependency on sibling packages. Because AdonisJS evaluates `config/*.ts` during `app.init()` before providers boot, import `services/main` dynamically inside async config callbacks (controllers and application services use a normal top-level `import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'`):

```ts
import {
  fromAccessControlChange,
  fromAccountKitCredentialChange,
  fromAccountKitLifecycle,
  withMasqueradeContext,
} from '@kevinjohn/adonisjs-audit-log/adapters'

// Inside config/account_kit.ts:
onCredentialsChangedTransaction: async (user, context, trx) => {
  const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
  await auditLog.record(fromAccountKitCredentialChange(user, context), { client: trx })
}
onLifecycleNotification: async (event) => {
  const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
  await auditLog.record(fromAccountKitLifecycle(event))
}

// Inside config/access_control.ts:
onMembershipChanged: async (change, trx) => {
  const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
  await auditLog.record(fromAccessControlChange(change), { client: trx })
}

// Inside an HTTP controller (top-level import of auditLog works normally):
const fields = await masqueradeAudit.fields(ctx)
await auditLog.record(withMasqueradeContext(event, fields), { client: trx })
```

See all four runnable example apps (API, Hypermedia, Inertia React, and Inertia Vue) wired end-to-end in the [Starter Examples Audit Log cookbook](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/blob/main/docs/cookbook/audit-log.md).

### Query & stream the timeline

```ts
const page = await auditLog.list({
  scope: { type: 'team', id: team.id },
  actionPrefix: 'membership.',
  order: 'desc', // or 'asc' for chronological timelines
  limit: 25,
  cursor: request.input('cursor'),
})

// Stream bounded keyset pages without loading every event into memory:
for await (const event of auditLog.iterate({
  scope: { type: 'team', id: team.id },
  from: '2026-10-01T00:00:00.000Z',
  order: 'asc',
})) {
  // process or ship `event`
}
```

### Export & prune events

```sh
# Stream chronological NDJSON to stdout or a file:
node ace audit-log:export --scope-type=team --scope-id=10 --from=2026-10-01T00:00:00.000Z
node ace audit-log:export --action-prefix=membership. --output=team-10-audit.ndjson

# Prune old events in bounded batches:
node ace audit-log:prune --older-than-days=90 --batch-size=1000
node ace audit-log:prune --older-than-days=90 --json
```

### Testing fakes

```ts
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import { AuditLogFakes } from '@kevinjohn/adonisjs-audit-log/testing'

using fake = AuditLogFakes.install(auditLog)
// ...run code under test...
const entry = fake.assertRecorded('team.settings.updated', (item) => item.transactional)
fake.assertNotRecorded('membership.removed')
```

## Errors

Import the `errors` namespace from `@kevinjohn/adonisjs-audit-log` and branch on `instanceof` or `error.code`:

| Code                          | Class                              | When thrown                                                                            |
| ----------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------- |
| `E_AUDIT_INVALID_EVENT`       | `AuditInvalidEventException`       | Invalid action, actor, source, timestamp, non-plain metadata, cycle, or depth exceeded |
| `E_AUDIT_METADATA_TOO_LARGE`  | `AuditMetadataTooLargeException`   | Serialized metadata exceeds `maxMetadataBytes` (exposes `actualBytes` and `maxBytes`)  |
| `E_AUDIT_INVALID_CURSOR`      | `AuditInvalidCursorException`      | Malformed, non-calendar, or out-of-range cursor passed to `auditLog.list()`            |
| `E_AUDIT_UNSUPPORTED_DIALECT` | `AuditUnsupportedDialectException` | Invoked against a Lucid dialect other than SQLite or PostgreSQL                        |

Configuration and programmer-contract errors throw `InvalidArgumentsException` or `RuntimeException` from `@adonisjs/core/exceptions`.

## Supported versions

- **Node.js:** `>= 24.11.1`
- **AdonisJS Core:** `^7.0.0`
- **AdonisJS Lucid:** `^22.0.0`
- **Luxon:** `^3.0.0` (Lucid 22 requires `^3.4.4`)
- **Databases:** SQLite (`better-sqlite3`) and PostgreSQL 16 (`pg`)
- **TypeScript:** `^5.9.3 || ^6.0.3`

## Documentation & Community

- [Searchable documentation](https://kevinjohn.github.io/oss-adonisjs-audit-log/) ([source](docs/README.md))
- [Working examples & cookbook](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/blob/main/docs/cookbook/audit-log.md) (API, Hypermedia, Inertia React, and Inertia Vue)
- [Security & redaction guide](docs/guide/security-and-redaction.md)
- [Schema & operations guide](docs/guide/schema-and-operations.md)
- [User-story catalogue](user-stories/README.md)
- [Architecture decisions](DECISIONS.md)
- [Contributing](.github/CONTRIBUTING.md)
- [Security policy](.github/SECURITY.md)
- [Changelog](CHANGELOG.md)

## Licence

[MIT](LICENSE.md)
