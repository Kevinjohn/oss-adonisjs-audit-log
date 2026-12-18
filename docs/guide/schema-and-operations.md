# Schema & Operations

## Table Layout (`audit_events`)

`createAuditEventsTableV1` creates one table with zero foreign keys so deleting a user, team, or invitation never cascades away historical entries:

| Column                        | SQLite                              | PostgreSQL 16           | Nullable | Notes                                                        |
| ----------------------------- | ----------------------------------- | ----------------------- | -------- | ------------------------------------------------------------ |
| `id`                          | `INTEGER PRIMARY KEY AUTOINCREMENT` | `BIGSERIAL PRIMARY KEY` | No       | Monotonic tie-breaker normalized to `string`                 |
| `recorded_at`                 | `TEXT`                              | `TEXT COLLATE "C"`      | No       | Canonical UTC ISO-8601 (`YYYY-MM-DDTHH:mm:ss.sssZ`)          |
| `action`                      | `TEXT`                              | `TEXT COLLATE "C"`      | No       | Dotted lowercase identifier (e.g. `membership.role_changed`) |
| `outcome`                     | `TEXT`                              | `TEXT`                  | No       | `succeeded`, `denied`, or `failed`                           |
| `source`                      | `TEXT`                              | `TEXT`                  | No       | Producer namespace (e.g. `account-kit`, `app`)               |
| `operation_id`                | `TEXT`                              | `TEXT`                  | Yes      | Idempotent retry key                                         |
| `request_id`                  | `TEXT`                              | `TEXT`                  | Yes      | HTTP request or job correlation ID                           |
| `actor_kind`                  | `TEXT`                              | `TEXT`                  | No       | `user`, `operator`, `system`, or `anonymous`                 |
| `actor_id`                    | `TEXT`                              | `TEXT`                  | Yes      | Opaque actor ID (integer or UUID stored as text)             |
| `actor_incarnation`           | `TEXT`                              | `TEXT`                  | Yes      | Account lifetime / Masquerade incarnation                    |
| `effective_actor_id`          | `TEXT`                              | `TEXT`                  | Yes      | Impersonated account ID when masquerading                    |
| `effective_actor_incarnation` | `TEXT`                              | `TEXT`                  | Yes      | Impersonated account incarnation                             |
| `masquerade_mode_id`          | `TEXT`                              | `TEXT`                  | Yes      | Active masquerade mode ID                                    |
| `masquerade_access`           | `TEXT`                              | `TEXT`                  | Yes      | `view` or `edit`                                             |
| `scope_type`, `scope_id`      | `TEXT`                              | `TEXT`                  | Yes      | Tenant/workspace scope                                       |
| `subject_type`, `subject_id`  | `TEXT`                              | `TEXT`                  | Yes      | Affected domain resource                                     |
| `metadata`                    | `JSON` (`TEXT`)                     | `JSONB`                 | No       | Validated, redacted JSON object                              |

## Indexes

| Index                   | Columns                                                                | Purpose                                                         |
| ----------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------- |
| `*_timeline_idx`        | `(recorded_at, id)`                                                    | Global timeline pagination and retention pruning                |
| `*_scope_idx`           | `(scope_type, scope_id, recorded_at, id)`                              | Tenant/workspace audit feeds                                    |
| `*_actor_idx`           | `(actor_id, recorded_at, id)`                                          | Actions performed by an actor                                   |
| `*_effective_actor_idx` | `(effective_actor_id, recorded_at, id)`                                | Actions performed while masquerading as an account              |
| `*_subject_idx`         | `(subject_type, subject_id, recorded_at, id)`                          | History of a specific resource                                  |
| `*_action_idx`          | `(action, recorded_at, id)`                                            | Exact action and `actionPrefix` (`LIKE ... ESCAPE '!'`) queries |
| `*_operation_unique`    | `UNIQUE (source, operation_id, action) WHERE operation_id IS NOT NULL` | Idempotent `ON CONFLICT DO NOTHING` retries                     |

On PostgreSQL 16, declaring `recorded_at` and `action` with `COLLATE "C"` guarantees byte-wise B-tree ordering and indexed `LIKE 'prefix%' ESCAPE '!'` scans even on databases initialised with `en_US.utf8` or ICU collations.

## Scheduling Retention Pruning

`auditLog.prune()` can run from cron, Kubernetes `CronJob`, or multiple concurrent app pods:

- On PostgreSQL 16, each batch runs an atomic `WITH doomed AS (SELECT id ... LIMIT ? FOR UPDATE SKIP LOCKED) DELETE ... RETURNING id` CTE so overlapping pruners skip locked candidates and avoid counting the same deletion twice. A short batch can stop while other pruners still hold locks.
- On SQLite, each batch deletes bounded ID slices and counts actual deleted rows so the single writer is never held by an unbounded `DELETE`.

Example nightly cron job:

```sh
0 3 * * * cd /srv/app && node ace audit-log:prune --older-than-days=90 --batch-size=1000 --max-batches=100 --json
```

If `reachedBatchLimit` is `true` in the JSON output, schedule a follow-up pass or increase `--max-batches` to catch up on backlog without holding long locks.
