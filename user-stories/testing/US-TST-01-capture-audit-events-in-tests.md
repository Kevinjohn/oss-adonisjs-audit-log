# US-TST-01 — Capture audit events in tests

As a test developer, I want to capture audit events in tests so that I can assert the audit payload without persisting it.

- **Status:** Current
- **Access:** Test developer with an AuditLog instance
- **Entry:** `AuditLogFakes.install(auditLog)` or `auditLog.fake()`
- **Documentation:** [Guide](../../README.md#testing-fakes)
- **Source:** [main.ts](../../src/testing/main.ts)
- **Coverage:** [testing_fakes.spec.ts](../../tests/testing_fakes.spec.ts)

## Acceptance criteria

- Each install starts a new capture. `events` exposes capture entries and `recorded(action?)` returns all, exact matches or prefix matches when the string ends in a dot. `assertRecorded` returns the first matching entry or throws, and `assertNotRecorded` throws if a match exists. Their optional predicates receive a `RecordedFakeEvent`.
- `record` and `recordMany` still validate, redact and deduplicate. `transactional` means a client option was passed for writes; it does not simulate commit or rollback. `prune` uses captured rows and can emit a fake receipt. `list` and `iterate` continue querying Lucid.
- `clear()` empties entries and deduplication keys while retaining the ID sequence. Use `using` disposal or `fake.restore()` to restore the current scope; either manager-level restore clears the current fake. A stale handle cannot clear a newer fake.

## User flow

```mermaid
flowchart TD
    A["Install an audit capture"] --> B["Exercise code under test"]
    B --> C{"Audit assertions pass?"}
    C -->|Yes| D["Finish or clear capture for the next check"]
    C -->|No| E["Read assertion failure and inspect events"]
    D --> F["Dispose or restore capture"]
    E --> F
```

## Code flow

```mermaid
flowchart TD
    A["AuditLogFakes.install delegates to AuditLog.fake"] --> B["Replace active FakeState and return handle"]
    B --> C{"Code under test calls?"}
    C -->|record or recordMany| D["prepareAuditEvent then #recordIntoFake"]
    C -->|prune| E["Validate options then #pruneFake"]
    C -->|list or iterate| F["Use ordinary Lucid query path"]
    D --> G["recorded and assertions inspect capture; throw AssertionError when unmet"]
    E --> G
    G --> H["restore or Symbol.dispose clears matching current state"]
    B --> I["AuditLogFakes.restore delegates to AuditLog.restore to clear active fake"]
```

**Code references:** [main.ts](../../src/testing/main.ts), [audit_log.ts](../../src/audit_log.ts), [types.ts](../../src/types.ts).
