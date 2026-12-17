# US-REC-01 — Record an explicit event

As a host application developer, I want to record an explicit event so that an action and its outcome appear in audit history.

- **Status:** Current
- **Access:** Host developer with a booted manager or an explicit supported Lucid client
- **Entry:** `auditLog.record(event, options?)`
- **Documentation:** [Guide](../../docs/guide/getting-started.md#recording-events)
- **Source:** [audit_log.ts](../../src/audit_log.ts)
- **Coverage:** [audit_log_record.spec.ts](../../tests/audit_log_record.spec.ts)

## Acceptance criteria

- Supply an [event payload](../../docs/guide/getting-started.md#event-input). The optional `options.client` selects the query client. Use the same transaction for coupled domain and audit writes; omit it for an independent attempt record outside the domain transaction.
- Expect `{ kind: 'recorded', id }` with a string ID or `{ kind: 'duplicate', id: null }` when the non-null operation key already exists. Keep the same `source`, `operationId` and `action` for retries of one operation.
- Invalid events, custom redactor failures and oversized metadata reject before SQL. Client, dialect and SQL failures reject separately. The caller owns transaction commit/rollback for an explicit transaction. A configured fake captures the event in memory.

## User flow

```mermaid
flowchart TD
    A["Choose the event and whether it shares the domain transaction"] --> B["Record the event"]
    B --> C{"Result?"}
    C -->|Recorded| D["Use the event ID and finish any caller-owned transaction"]
    C -->|Duplicate| E["Treat the operation as already recorded"]
    C -->|Rejected| F["Correct the data or resolve the storage error before retrying"]
```

## Code flow

```mermaid
flowchart TD
    A["AuditLog.record(event, options)"] --> B{"prepareAuditEvent and prepareAuditMetadata"}
    B -->|Reject| C["Propagate error before SQL"]
    B -->|Ready| D{"Fake installed?"}
    D -->|Yes| E["#recordIntoFake captures or deduplicates"]
    D -->|No| F["#resolveClient and requireSupportedDialect"]
    F --> G{"#insertRow: operationId supplied?"}
    G -->|Yes| H["INSERT ON CONFLICT DO NOTHING on operation key"]
    G -->|No| I["Insert on the selected client"]
    H -->|Conflict| J["Return duplicate and null ID"]
    H -->|Inserted| K["Return recorded and string ID"]
    I --> K
    F -.-> L["Propagate client, dialect or SQL error"]
    H -.-> L
    I -.-> L
```

**Code references:** [audit_log.ts](../../src/audit_log.ts), [event_validation.ts](../../src/event_validation.ts), [redaction.ts](../../src/redaction.ts), [dialect.ts](../../src/dialect.ts), [schema.ts](../../src/schema.ts), [errors.ts](../../src/errors.ts).
