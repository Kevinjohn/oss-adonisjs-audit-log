# US-OPS-02 — Prune old rows from application code

As a host application developer, I want to prune old rows from application code so that the host can apply retention in bounded runs.

- **Status:** Current
- **Access:** Host developer with a booted manager or an explicit supported Lucid client
- **Entry:** `auditLog.prune(options?)`
- **Documentation:** [Guide](../../docs/guide/pruning-and-querying.md#batched-retention-pruning)
- **Source:** [audit_log.ts](../../src/audit_log.ts)
- **Coverage:** [audit_log_prune.spec.ts](../../tests/audit_log_prune.spec.ts)

## Acceptance criteria

- Supply at most one cutoff input: `before` is a Date, Luxon DateTime or ISO string with zone; `olderThanDays` is an integer 1–3650 and defaults to `defaultRetentionDays` relative to the configured clock. Only rows strictly earlier are eligible.
- [Batch and receipt options](../../docs/guide/pruning-and-querying.md#prune-options) control one run. Empty runs and disabled receipts return `receiptId: null`. A full final batch probes for remaining rows before reporting `reachedBatchLimit`.
- Invalid options fail before deletion, as does an invalid receipt actor when receipts are enabled. A late batch or receipt failure can leave earlier deletes in place when no caller transaction is used. In fake mode a receipt failure can leave events removed from the capture. Fake pruning retains their operation keys until the capture is cleared or replaced, while database pruning removes the keys with the rows.

## User flow

```mermaid
flowchart TD
    A["Choose cutoff, batch budget and receipt preference"] --> B{"Prune accepted?"}
    B -->|No| C["Correct options before retrying"]
    B -->|Yes| D["Delete eligible rows up to this run's budget"]
    D -->|Storage or receipt fails| E["Check already deleted rows and any missing receipt"]
    D -->|Completed| F["Read counts and optional receipt ID"]
    F -->|Batch limit reached with more rows| G["Run a follow-up pass"]
    G --> B
```

## Code flow

Receipt persistence uses [Record an explicit event](../recording/US-REC-01-record-an-explicit-event.md#code-flow).

```mermaid
flowchart TD
    A["AuditLog.prune"] --> B{"Validate cutoff, bounds and receipt actor when enabled"}
    B -->|Invalid| C["Reject before deletion"]
    B -->|Valid| D{"Fake or database?"}
    D -->|Fake| E["#pruneFake removes captured events and retains operation keys"]
    D -->|Database| F["#resolveClient and requireSupportedDialect"]
    F --> G{"Dialect"}
    G -->|PostgreSQL| H["Atomic ordered DELETE CTE with SKIP LOCKED"]
    G -->|SQLite| I["Select oldest bounded IDs, then delete selected IDs"]
    H --> J{"Batch finish or continue?"}
    I --> J
    J -->|Full batch and more budget| G
    J -->|Full batch at budget| K["Probe for remaining eligible rows"]
    J -->|Empty or short batch| L{"Receipt enabled and rows deleted?"}
    K --> L
    L -->|Yes| M["record audit_log.pruned using the same client"]
    L -->|No| N["Return prune summary with null receiptId"]
    M --> O["Return prune summary with receipt ID"]
    F -.-> P["Reject; without caller transaction earlier deletes may persist"]
    H -.-> P
    I -.-> P
    K -.-> P
    M -.-> P
    E --> R{"Receipt enabled and events removed?"}
    R -->|No| Q["Return in-memory prune summary"]
    R -->|Yes| S["prepareAuditEvent and #recordIntoFake for receipt"]
    S -->|Success| Q
    S -->|Failure| T["Reject after removing events from capture"]
```

**Code references:** [audit_log.ts](../../src/audit_log.ts), [timestamps.ts](../../src/timestamps.ts), [dialect.ts](../../src/dialect.ts), [event_validation.ts](../../src/event_validation.ts).
