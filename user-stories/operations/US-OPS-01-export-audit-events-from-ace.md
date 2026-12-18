# US-OPS-01 — Export audit events from Ace

As a deployment operator, I want to export audit events from Ace so that I can deliver matching events as NDJSON.

- **Status:** Operator
- **Access:** Operator with Ace access and a bootable app with a migrated audit database
- **Entry:** `node ace audit-log:export`
- **Documentation:** [Guide](../../docs/guide/pruning-and-querying.md#ace-export-flags)
- **Source:** [audit_log_export.ts](../../commands/audit_log_export.ts)
- **Coverage:** [commands.spec.ts](../../tests/commands.spec.ts)

## Acceptance criteria

- All [export flags](../../docs/guide/pruning-and-querying.md#ace-export-flags) are optional and there is no confirmation prompt. Order defaults to ascending, unlike the library iterator.
- Without `--output`, Ace logs one JSON object per event and no completion count. With a path, it opens a UTF-8 file for writing (truncating an existing file) and logs the count after the stream finishes. Blank paths and invalid flags reject before opening a file.
- A later query or write failure can leave partial output, including a partial file. Correct the cause and choose the retry destination before rerunning.

## User flow

```mermaid
flowchart TD
    A["Choose filters and optionally an output path"] --> B["Run the Ace export command"]
    B -->|Invalid options| C["Correct flags before rerunning"]
    B -->|No file requested| D["Read events from stdout"]
    B -->|File requested| E["Write events to the chosen file"]
    E -->|Completed| F["See the exported count"]
    D -->|Failure| G["Check partial output and correct the cause"]
    E -->|Failure| G
```

## Code flow

Source follows command output and delegates event retrieval to [Stream matching audit events](../querying/US-QRY-02-stream-matching-audit-events.md#code-flow).

```mermaid
flowchart TD
    A["Ace starts app and calls AuditLogExport.run"] --> B["Parse order, actor and outcome enums and paired scope/subject flags"]
    B --> C["Resolve audit_log.manager; validate AuditLog.iterate options eagerly"]
    B -.-> D["Reject invalid arguments before output"]
    C -.-> D
    C --> E{"output set?"}
    E -->|No| F["Consume iterator and logger.log each JSON event"]
    E -->|Yes| G["Reject blank path or createWriteStream and await open"]
    G -->|Open| H["Consume iterator; stream.write with drain backpressure"]
    G -->|Failure| I["Propagate setup or file error"]
    H --> J["stream.end and await finished"]
    J --> K["logger.success with count and path"]
    H -.-> L["Destroy stream and rethrow; partial file may remain"]
    J -.-> L
    F -.-> M["Propagate read error; prior lines may remain"]
```

**Code references:** [audit_log_export.ts](../../commands/audit_log_export.ts), [audit_log.ts](../../src/audit_log.ts).
