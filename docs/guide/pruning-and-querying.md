# Querying & Pruning

## Keyset Cursor Pagination

`auditLog.list()` returns rows ordered deterministically by `(recorded_at DESC, id DESC)`, defaulting to 25 rows per page (maximum 100):

```ts
const page = await auditLog.list({
  scope: { type: 'team', id: team.id },
  actionPrefix: 'membership.',
  from: '2026-12-01T00:00:00.000Z',
  limit: 25,
  cursor: request.input('cursor'),
})
```

Composite indexes on `audit_events` back timeline reads (`recorded_at, id`), `scope`, `actorId`, `effectiveActorId`, `subject`, `action` / `actionPrefix` (using `text collate "C"` on PostgreSQL 16 so prefix `LIKE` queries stay indexed under any database locale), and `(source, operationId, action)`. Additional filters (`actorKind`, `outcome`, `requestId`, `operationId` alone) apply as residual predicates within the narrowed timeline or scope slice.

## Batched Retention Pruning

`auditLog.prune()` deletes rows strictly older than the cutoff in bounded batches (`batchSize`, default `1000`; `maxBatches`, default `100`) so neither SQLite's single writer nor PostgreSQL WAL is blocked by an unbounded `DELETE`.

```sh
node ace audit-log:prune --older-than-days=90 --batch-size=1000
node ace audit-log:prune --older-than-days=90 --no-receipt --json
```

When one or more rows are deleted and `--no-receipt` is not passed, `prune()` records a single `audit_log.pruned` summary event with `{ cutoff, deletedCount, batches, reachedBatchLimit }`.
