# US-REC-02 — Record an event batch

As a host application developer, I want to record an event batch so that related audit events are accepted together under one transaction boundary.

- **Status:** Current
- **Access:** Host developer with a booted manager or an explicit supported Lucid client
- **Entry:** `auditLog.recordMany(events, options?)`
- **Documentation:** [Guide](../../docs/guide/getting-started.md#recording-an-event-batch)
- **Source:** [audit_log.ts](../../src/audit_log.ts)
- **Coverage:** [audit_log_record.spec.ts](../../tests/audit_log_record.spec.ts)

## Acceptance criteria

- `events` is an array of 0–500 [event payloads](../../docs/guide/getting-started.md#event-input). Empty input returns `[]`. Every event must pass validation and redaction before any insert.
- Omit `options.client` for a package-owned transaction. With an explicit client the package uses it directly. Pass a transaction and roll it back on failure when atomicity is required.
- Results preserve input order and include the recorded or duplicate result for each event. Fake mode returns the same result shapes without SQL.

## User flow

```mermaid
flowchart TD
    A["Submit the batch and choose its transaction boundary"] --> B{"Any events?"}
    B -->|No| C["Receive an empty result"]
    B -->|Yes| D{"Batch accepted?"}
    D -->|Yes| E["Receive one result per input event"]
    D -->|No| F["Correct inputs or storage and roll back caller-owned transaction if needed"]
```

## Code flow

```mermaid
flowchart TD
    A["AuditLog.recordMany"] --> B{"Check array and 500-event limit"}
    B -->|Invalid| C["InvalidArgumentsException"]
    B -->|Empty| D["Return empty array"]
    B -->|Non-empty| E{"prepareAuditEvent for every item"}
    E -->|Reject| F["Propagate error before SQL"]
    E -->|Valid| G{"Which client path?"}
    G -->|Fake| H["#recordIntoFake for each row"]
    G -->|Explicit client| I["requireSupportedDialect, then #insertRow on caller client"]
    G -->|Default| J["#resolveClient and requireSupportedDialect, then transaction wraps #insertRow loop"]
    I -->|Failure| K["Propagate; caller owns rollback if transactional"]
    J -->|Failure| L["Propagate; Lucid transaction rolls back failed insert loop"]
    I --> M["Return ordered recorded/duplicate results"]
    J --> M
    H --> M
```

**Code references:** [audit_log.ts](../../src/audit_log.ts), [event_validation.ts](../../src/event_validation.ts), [redaction.ts](../../src/redaction.ts), [dialect.ts](../../src/dialect.ts).
