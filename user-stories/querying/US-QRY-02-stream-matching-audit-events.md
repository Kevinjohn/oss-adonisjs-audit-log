# US-QRY-02 — Stream matching audit events

As a host application developer, I want to stream matching audit events so that a background consumer can process a bounded page at a time.

- **Status:** Current
- **Access:** Host developer with a booted manager or an explicit supported Lucid client
- **Entry:** `auditLog.iterate(options?)` consumed with `for await`
- **Documentation:** [Guide](../../docs/guide/pruning-and-querying.md#streaming-iteration--ndjson-export)
- **Source:** [audit_log.ts](../../src/audit_log.ts)
- **Coverage:** [audit_log_list.spec.ts](../../tests/audit_log_list.spec.ts)

## Acceptance criteria

- Use the [shared filters](../../docs/guide/pruning-and-querying.md#query-filters). `order` defaults to `desc`; `batchSize` defaults to 100 (integer 1–100); optional `limit` is a positive integer cap across pages. Iteration starts at the first page and manages its own cursor.
- Invalid paging options and dates throw at the call. Storage errors surface when consuming pages and the consumer may already have processed rows. The caller can stop early; the generator does not open a snapshot transaction for the run.

## User flow

```mermaid
flowchart TD
    A["Choose filters, order and optional total cap"] --> B{"Options accepted?"}
    B -->|No| C["Correct options"]
    B -->|Yes| D["Consume events in order"]
    D -->|Query fails| E["Handle any already processed results before retrying"]
    D -->|End, cap or consumer stops| F["Finish"]
```

## Code flow

Paging uses [Browse a filtered audit timeline](../querying/US-QRY-01-browse-a-filtered-audit-timeline.md#code-flow).

```mermaid
flowchart TD
    A["AuditLog.iterate"] --> B{"Validate batchSize, limit, order and dates now"}
    B -->|Invalid| C["Throw InvalidArgumentsException"]
    B -->|Valid| D["Return #iteratePages generator"]
    D --> E["On consumption, call list with current cursor and remaining page size"]
    E -->|Reject| F["Propagate query error to consumer"]
    E --> G["Yield AuditEventRecord items"]
    G -->|More rows and budget| E
    G -->|End or total limit| H["Return"]
```

**Code references:** [audit_log.ts](../../src/audit_log.ts), [timestamps.ts](../../src/timestamps.ts).
