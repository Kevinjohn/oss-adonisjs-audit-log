# US-OPS-03 — Run retention from Ace

As a deployment operator, I want to run retention from Ace so that I can schedule and monitor bounded cleanup runs.

- **Status:** Operator
- **Access:** Operator with Ace access and a bootable app with a migrated audit database
- **Entry:** `node ace audit-log:prune`
- **Documentation:** [Guide](../../docs/guide/pruning-and-querying.md#batched-retention-pruning)
- **Source:** [audit_log_prune.ts](../../commands/audit_log_prune.ts)
- **Coverage:** [commands.spec.ts](../../tests/commands.spec.ts)

## Acceptance criteria

- `--older-than-days`, `--batch-size` and `--max-batches` are optional; they use the [library defaults and limits](../../docs/guide/pruning-and-querying.md#prune-options). `--no-receipt` suppresses the operator-kind receipt. `--json` emits the summary object; default output is a human-readable success line. Ace accepts no explicit cutoff timestamp, dry-run flag or confirmation prompt for this command.
- Each run reports its own results, including the cutoff and deleted count. Schedule another pass if the batch limit left eligible rows. A failed command can leave prior deletes in place; check the underlying failure and missing receipt before rerunning.

## User flow

```mermaid
flowchart TD
    A["Run Ace prune with optional budget and output flags"] --> B{"Run succeeds?"}
    B -->|No| C["Inspect failure and any already deleted rows"]
    B -->|Yes| D["Read JSON or the human-readable summary"]
    D -->|Eligible backlog remains| A
    D -->|No batch-limit backlog reported| E["Finish"]
```

## Code flow

Deletion and recovery follow [Prune old rows from application code](US-OPS-02-prune-old-rows-from-application-code.md#code-flow).

```mermaid
flowchart TD
    A["Ace starts app and calls AuditLogPrune.run"] --> B["Resolve audit_log.manager"]
    B --> C["AuditLog.prune with flags, actor.kind operator and no explicit client"]
    C -->|Failure| D["Command propagates error without summary"]
    C -->|Success| E{"json flag?"}
    E -->|Yes| F["logger.log serializes AuditPruneResult"]
    E -->|No| G["logger.success with count, cutoff and optional follow-up and receipt notes"]
```

**Code references:** [audit_log_prune.ts](../../commands/audit_log_prune.ts), [audit_log.ts](../../src/audit_log.ts).
