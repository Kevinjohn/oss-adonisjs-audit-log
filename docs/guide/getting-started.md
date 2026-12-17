# Getting Started

## Installation

```sh
pnpm add https://github.com/Kevinjohn/oss-adonisjs-audit-log/releases/download/v0.2.2/kevinjohn-adonisjs-audit-log-0.2.2.tgz
node ace configure @kevinjohn/adonisjs-audit-log
node ace migration:run
```

## Recording Events

Pass `{ client: trx }` inside a Lucid transaction so domain writes and audit rows commit or roll back together:

```ts
import db from '@adonisjs/lucid/services/db'
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'

await db.transaction(async (trx) => {
  await auditLog.record(
    {
      action: 'project.archived',
      outcome: 'succeeded',
      source: 'app',
      actor: { kind: 'user', id: user.id },
      scope: { type: 'team', id: team.id },
      subject: { type: 'project', id: project.id },
      requestId: ctx.request.id(),
      metadata: { reason: 'completed' },
    },
    { client: trx }
  )
})
```

For denied or failed attempts whose audit row must survive a rolled-back domain transaction, call `auditLog.record(...)` without `{ client }`.

## Metadata Safety

Before the event insert, `@kevinjohn/adonisjs-audit-log` validates that `metadata` is a plain JSON object within `maxMetadataDepth` (default `5`) and `maxMetadataBytes` (default `16_384` UTF-8 bytes), and recursively scrubs built-in sensitive key substrings (such as `password`, `token`, `secret`, `proof`, `cookie`, `authorization`, `apiKey`, `credential`, `csrf`) plus any configured `redactKeys`.

## Configuration

Export `defineConfig({...})` from `config/audit_log.ts`. All settings are optional.

| Option                 | Default and contract                                                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `connection`           | Default Lucid connection. Supply a non-empty name; surrounding whitespace is trimmed. An explicit query client takes precedence.                                                           |
| `tableName`            | `audit_events`. Use a lowercase SQL identifier matching `^[a-z_][a-z0-9_]{0,62}$`. Match the migration and connection to this setting before writing events.                               |
| `redactKeys`           | `[]` in addition to the built-in keys. Array entries must be non-empty strings.                                                                                                            |
| `redact`               | No custom callback. The callback receives already scrubbed metadata and must synchronously return a plain JSON object. See [Custom Redaction](security-and-redaction.md#custom-redaction). |
| `maxMetadataDepth`     | `5`, integer 1–10.                                                                                                                                                                         |
| `maxMetadataBytes`     | `16384`, integer 256–65536.                                                                                                                                                                |
| `defaultRetentionDays` | `90`, integer 1–3650.                                                                                                                                                                      |
| `clock`                | `() => DateTime.utc()`. Supply a function returning a Luxon DateTime. Used for missing event timestamps and relative pruning cutoffs.                                                      |

For a customized migration, pass `{ tableName, dialect }` to `createAuditEventsTableV1(schema, options?)` and use the matching table in the migration's rollback. The generated default migration passes Lucid's dialect and uses `audit_events`.

## Event Input

| Argument                   | Required/default/conditions                                                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `action`                   | Required. Two or more dot-separated lowercase segments, each starting with a letter and containing letters, digits or underscores. Maximum 128 UTF-8 bytes. |
| `source`                   | Required. A lowercase letter followed by up to 63 lowercase letters, digits, underscores or hyphens.                                                        |
| `outcome`                  | Required: `succeeded`, `denied` or `failed`.                                                                                                                |
| `actor`                    | Required with `kind` of `user`, `operator`, `system` or `anonymous`. `id` is required for `user` and optional otherwise. `incarnation` is optional.         |
| `effectiveActor`           | Optional or null. If provided, requires `id`. Optional `incarnation`, `modeId` and `access` (`view` or `edit`) default to null.                             |
| `scope`, `subject`         | Each optional or null. If supplied, use `{ type, id }`. Type uses the same syntax as `source`.                                                              |
| `operationId`, `requestId` | Optional identifiers, default null. Only `operationId` participates in deduplication.                                                                       |
| `recordedAt`               | A Date, Luxon DateTime or ISO-8601 string with `Z` or explicit offset. Defaults to the configured clock when omitted.                                       |
| `metadata`                 | Optional plain object, default `{}`. See [redaction and limits](security-and-redaction.md).                                                                 |

Actor, effective actor, scope and subject IDs and `effectiveActor.modeId` accept safe integers or strings. The public types for `operationId`, `requestId` and both incarnation fields accept strings or null. Strings are trimmed and must be non-empty, at most 128 UTF-8 bytes and free of control characters. Omitted nullable identification fields are stored as null. Audit actor fields describe attribution supplied by the host. The host enforces authorization.

## Recording an Event Batch

Pass an array of up to 500 event inputs to `auditLog.recordMany(events, { client }?)`. The library validates and redacts the full array before writing and returns recorded or duplicate results in input order. A non-empty database batch opens a transaction when the caller omits the client. With an explicit client the database batch runs on that client, and the caller owns the transaction boundary. An empty batch returns immediately and a fake captures rows in memory.
