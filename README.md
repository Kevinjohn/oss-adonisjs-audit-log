# `@kevinjohn/adonisjs-audit-log`

Explicit, transactional security and domain audit logging for AdonisJS 7 and Lucid on SQLite and PostgreSQL 16.

Built first to unify the audit hooks emitted across the `oss-adonisjs-*` suite (`account-kit`, `access-control`, `masquerade`, `account-admission`, `confirm-action-with-password`, `lucid-soft-delete`, `origin-guard`, and `sqlite-backup`), while working cleanly in any standalone AdonisJS 7 application with zero runtime dependencies.

- **Transactional atomicity:** pass `{ client: trx }` so domain mutations and audit rows commit or roll back together, or omit it for denied/failed attempts that must survive rollback.
- **Dual-identity native:** first-class `actor` and `effectiveActor` fields with Masquerade mode, access level, and incarnation preservation.
- **Fail-closed redaction & bounds:** recursive sensitive-key scrubbing, plain-JSON validation, depth caps, and UTF-8 byte caps run synchronously before any SQL executes (preventing PostgreSQL `25P02` transaction aborts).
- **Idempotent retries:** optional `operationId` paired with a partial unique index makes SQLite transaction retries safe without duplicating rows.
- **Deterministic keyset pagination & batched pruning:** `(recorded_at DESC, id DESC)` cursor reads and bounded-batch `audit-log:prune` maintenance.

## Install

Install the package from GitHub Releases and run AdonisJS configure:

```sh
pnpm add https://github.com/Kevinjohn/oss-adonisjs-audit-log/releases/download/v0.1.0/kevinjohn-adonisjs-audit-log-0.1.0.tgz
node ace configure @kevinjohn/adonisjs-audit-log
node ace migration:run
```

_(If published to a registry, `node ace add @kevinjohn/adonisjs-audit-log` runs the same configure hook.)_

## What `configure` changes

Running `node ace configure @kevinjohn/adonisjs-audit-log` (safe to run twice):

1. Creates `config/audit_log.ts` exporting `defineConfig(...)`.
2. Creates a `database/migrations/*_create_audit_events_table.ts` migration if one is not already present.
3. Registers `@kevinjohn/adonisjs-audit-log/audit_log_provider` and `@kevinjohn/adonisjs-audit-log/commands` in `adonisrc.ts`.

## Configuration

`config/audit_log.ts`:

```ts
import { defineConfig } from '@kevinjohn/adonisjs-audit-log'

export default defineConfig({
  // Optional named Lucid connection; defaults to Lucid's default connection.
  connection: undefined,
  // Table name; must match the migration.
  tableName: 'audit_events',
  // Extra case-insensitive key substrings scrubbed to '[REDACTED]'.
  redactKeys: ['nationalInsurance'],
  // Optional post-scrub custom redaction callback.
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

The `@kevinjohn/adonisjs-audit-log/adapters` subpath provides pure structural mappers with zero runtime dependency on sibling packages:

```ts
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import {
  fromAccessControlChange,
  fromAccountKitCredentialChange,
  fromAccountKitLifecycle,
  withMasqueradeContext,
} from '@kevinjohn/adonisjs-audit-log/adapters'

// Inside config/account_kit.ts:
onCredentialsChangedTransaction: async (user, context, trx) => {
  await auditLog.record(fromAccountKitCredentialChange(user, context), { client: trx })
}
onLifecycleNotification: async (event) => {
  await auditLog.record(fromAccountKitLifecycle(event))
}

// Inside config/access_control.ts:
onMembershipChanged: async (change, trx) => {
  await auditLog.record(fromAccessControlChange(change), { client: trx })
}

// Layer Masquerade fields onto any event:
const fields = await masqueradeAudit.fields(ctx)
await auditLog.record(withMasqueradeContext(event, fields), { client: trx })
```

### Query the timeline

```ts
const page = await auditLog.list({
  scope: { type: 'team', id: team.id },
  actionPrefix: 'membership.',
  limit: 25,
  cursor: request.input('cursor'),
})
```

### Prune old events

```sh
node ace audit-log:prune --older-than-days=90 --batch-size=1000
node ace audit-log:prune --older-than-days=90 --json
```

### Testing fakes

```ts
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import { AuditLogFakes } from '@kevinjohn/adonisjs-audit-log/testing'

using fake = AuditLogFakes.install(auditLog)
// ...run code under test...
assert.equal(fake.events.length, 1)
```

## Errors

Import the `errors` namespace from `@kevinjohn/adonisjs-audit-log` and branch on `instanceof` or `error.code`:

| Code                          | Class                              | When thrown                                                                            |
| ----------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------- |
| `E_AUDIT_INVALID_EVENT`       | `AuditInvalidEventException`       | Invalid action, actor, source, timestamp, non-plain metadata, cycle, or depth exceeded |
| `E_AUDIT_METADATA_TOO_LARGE`  | `AuditMetadataTooLargeException`   | Serialized metadata exceeds `maxMetadataBytes` (exposes `actualBytes` and `maxBytes`)  |
| `E_AUDIT_INVALID_CURSOR`      | `AuditInvalidCursorException`      | Malformed or tampered cursor passed to `auditLog.list()`                               |
| `E_AUDIT_UNSUPPORTED_DIALECT` | `AuditUnsupportedDialectException` | Invoked against a Lucid dialect other than SQLite or PostgreSQL                        |

Configuration and programmer-contract errors throw `InvalidArgumentsException` or `RuntimeException` from `@adonisjs/core/exceptions`.

## Supported versions

- **Node.js:** `>= 24.0.0`
- **AdonisJS Core:** `^7.0.0`
- **AdonisJS Lucid:** `^22.0.0`
- **Luxon:** `^3.0.0` (Lucid 22 requires `^3.4.4`)
- **Databases:** SQLite (`better-sqlite3`) and PostgreSQL 16 (`pg`)
- **TypeScript:** `^5.9.3 || ^6.0.3`

## Documentation & Community

- [Documentation site](docs/README.md)
- [Architecture decisions](DECISIONS.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Changelog](CHANGELOG.md)

## Licence

[MIT](LICENSE.md)
