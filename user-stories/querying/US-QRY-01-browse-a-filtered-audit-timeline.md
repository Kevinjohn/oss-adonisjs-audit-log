# US-QRY-01 — Browse a filtered audit timeline

As a host application developer, I want to browse a filtered audit timeline so that the host can display one deterministic page of relevant activity.

- **Status:** Current
- **Access:** Host developer with a booted manager or an explicit supported Lucid client
- **Entry:** `auditLog.list(options?)`
- **Documentation:** [Guide](../../docs/guide/pruning-and-querying.md#keyset-cursor-pagination)
- **Source:** [audit_log.ts](../../src/audit_log.ts)
- **Coverage:** [audit_log_list.spec.ts](../../tests/audit_log_list.spec.ts)

## Acceptance criteria

- Use the [shared filters](../../docs/guide/pruning-and-querying.md#query-filters). `limit` defaults to 25 (integer 1–100); `order` is `asc` or `desc` (default). Omit `cursor` or pass null to start; pass `nextCursor` with the same order and filters to continue. Cursors encode order but do not enforce filter identity or authorization.
- Receive `{ items, nextCursor, hasMore }`. Empty queries return no items and no cursor. Ties use row ID in the same direction as timestamp. Invalid options, malformed or direction-mismatched cursor and storage failures reject. Use host-owned scoping and access policy on every page.

## User flow

```mermaid
flowchart TD
    A["Request the first page with filters and order"] --> B{"Page available?"}
    B -->|Error| C["Correct inputs or resolve the query failure"]
    B -->|Yes| D["Read items, or show an empty result"]
    D --> E{"Request next page?"}
    E -->|Yes, cursor exists| B
    E -->|No| F["Finish"]
```

## Code flow

```mermaid
flowchart TD
    A["AuditLog.list"] --> B{"Validate limit, order, cursor and dates"}
    B -->|Invalid| C["InvalidArgumentsException or E_AUDIT_INVALID_CURSOR"]
    B -->|Valid| D["#resolveClient, requireSupportedDialect, apply filters"]
    D --> E["Apply recordedAt and ID keyset boundary; fetch limit plus one"]
    E -->|Failure| F["Reject client or SQL error"]
    E --> G["mapDatabaseRowToRecord; encodeAuditCursor if more"]
    D -.-> F
    G --> H["Return items, nextCursor and hasMore"]
```

**Code references:** [audit_log.ts](../../src/audit_log.ts), [cursor.ts](../../src/cursor.ts), [timestamps.ts](../../src/timestamps.ts), [dialect.ts](../../src/dialect.ts).
