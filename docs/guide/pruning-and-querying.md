# Querying, Exporting & Pruning

## Keyset Cursor Pagination

`auditLog.list()` returns rows ordered deterministically by `(recorded_at, id)`, defaulting to newest-first (`order: 'desc'`) and 25 rows per page (maximum 100). Pass `order: 'asc'` for oldest-first chronological timelines and incident investigations:

```ts
const page = await auditLog.list({
  scope: { type: 'team', id: team.id },
  actionPrefix: 'membership.',
  from: '2026-12-01T00:00:00.000Z',
  order: 'asc',
  limit: 25,
  cursor: request.input('cursor'),
})
```

Each cursor encodes the producing query's sort direction so passing a `'desc'` cursor to an `'asc'` query (or vice versa) throws `E_AUDIT_INVALID_CURSOR`. Legacy `v0.1.0` cursors without an order field decode as `'desc'`.

Composite indexes on `audit_events` back timeline reads (`recorded_at, id`), `scope`, `actorId`, `effectiveActorId`, `subject`, `action` / `actionPrefix` (using `text collate "C"` on PostgreSQL 16 so prefix `LIKE` queries stay indexed under any database locale), and `(source, operationId, action)`. Because B-tree indexes scan forward and backward identically on SQLite and PostgreSQL 16, both `'desc'` and `'asc'` use the same indexes with no schema changes. Additional filters (`actorKind`, `outcome`, `requestId`, `operationId` alone) apply as residual predicates within the narrowed timeline or scope slice.

## Streaming Iteration & NDJSON Export

For compliance exports, customer data requests, and background sync jobs, stream events with bounded memory via `auditLog.iterate()` instead of loading every row into an array:

```ts
for await (const event of auditLog.iterate({
  scope: { type: 'team', id: team.id },
  from: '2026-10-01T00:00:00.000Z',
  to: '2026-12-31T23:59:59.999Z',
  order: 'asc',
  batchSize: 100,
})) {
  process.stdout.write(`${JSON.stringify(event)}\n`)
}
```

Or stream newline-delimited JSON (NDJSON) directly from Ace (defaults to `--order=asc`):

```sh
node ace audit-log:export --scope-type=team --scope-id=10 --from=2026-10-01T00:00:00.000Z
node ace audit-log:export --action-prefix=membership. --outcome=succeeded --output=export.ndjson
```

## Batched Retention Pruning

`auditLog.prune()` deletes rows strictly older than the cutoff in bounded batches (`batchSize`, default `1000`; `maxBatches`, default `100`) so neither SQLite's single writer nor PostgreSQL WAL is blocked by an unbounded `DELETE`.

```sh
node ace audit-log:prune --older-than-days=90 --batch-size=1000
node ace audit-log:prune --older-than-days=90 --no-receipt --json
```

When one or more rows are deleted and `--no-receipt` is not passed, `prune()` records a single `audit_log.pruned` summary event with `{ cutoff, deletedCount, batches, reachedBatchLimit }`.

## Query Filters

All filters are optional and combine with AND. They narrow stored rows and are available to both `list` and `iterate`.

| Option                        | Condition                                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| `scope`, `subject`            | Match both `type` and `id` of the supplied pair. IDs are converted to strings.                       |
| `actorKind`                   | `user`, `operator`, `system` or `anonymous`.                                                         |
| `actorId`, `effectiveActorId` | Exact initiating or effective actor ID, converted to a string.                                       |
| `action`, `actionPrefix`      | Exact action and literal prefix respectively. Prefix escapes SQL wildcard characters.                |
| `source`, `outcome`           | Exact producer and outcome. Outcome is `succeeded`, `denied` or `failed`.                            |
| `requestId`, `operationId`    | Exact correlation identifiers.                                                                       |
| `from`, `to`                  | Inclusive time bounds using Date, Luxon DateTime or ISO-8601 strings with `Z` or an explicit offset. |
| `client`                      | Optional explicit Lucid client. Omission uses the configured or default connection.                  |

## Ace Export Flags

Flags are optional. Omitted filters match all values within the other supplied filters.

| Flag                                                                                     | Default and contract                                                                                                                           |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `--scope-type`, `--scope-id`, `--subject-type`, `--subject-id`                           | Provide both non-empty values for each pair used.                                                                                              |
| `--actor-kind`, `--actor-id`, `--effective-actor-id`                                     | Same filters as the library, with string IDs.                                                                                                  |
| `--action`, `--action-prefix`, `--source`, `--outcome`, `--request-id`, `--operation-id` | Same filters as the library.                                                                                                                   |
| `--from`, `--to`                                                                         | Inclusive ISO-8601 strings with time zone.                                                                                                     |
| `--order`                                                                                | `asc` by default, or `desc`.                                                                                                                   |
| `--batch-size`                                                                           | `100` by default, integer 1–100.                                                                                                               |
| `--limit`                                                                                | Unbounded total by default; supply a positive integer to cap the total output.                                                                 |
| `--output`                                                                               | Stdout by default. A non-blank file path is opened for UTF-8 output and replaces existing contents. A later error can leave incomplete output. |

## Prune Options

| Option                      | Default and contract                                                                                                                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `before` or `olderThanDays` | Supply at most one. `before` accepts a Date, Luxon DateTime or ISO-8601 string with time zone. `olderThanDays` is an integer 1–3650, defaulting to `defaultRetentionDays` relative to the configured clock. |
| `batchSize`                 | `1000`, integer 1–10000.                                                                                                                                                                                    |
| `maxBatches`                | `100`, integer 1–1000.                                                                                                                                                                                      |
| `recordReceipt`             | `true`. Writes one receipt if a run deleted rows.                                                                                                                                                           |
| `actor`                     | `{ kind: 'system' }` in library calls or `{ kind: 'operator' }` from Ace. Validated when receipts are enabled.                                                                                              |
| `client`                    | Omit for the configured/default Lucid connection or supply an explicit query client or transaction.                                                                                                         |

The result includes `cutoff`, `deletedCount`, `batches`, `reachedBatchLimit`, and `receiptId`. `receiptId` is null when no receipt was written. Without a caller transaction, deletions can persist if a later batch or receipt fails. PostgreSQL skips rows locked by competing operations, so a short batch can stop while qualifying rows are still locked.
