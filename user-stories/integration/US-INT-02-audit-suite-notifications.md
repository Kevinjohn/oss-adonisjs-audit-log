# US-INT-02 — Audit suite notifications

As a host application developer, I want to audit suite notifications so that asynchronous lifecycle and admission outcomes appear in audit history.

- **Status:** Current
- **Access:** Host developer with an opt-in hook or caller and the corresponding suite payload
- **Entry:** Account Kit `onLifecycleNotification(event)` or Account Admission `onEvent(event)`
- **Documentation:** [Guide](../../docs/guide/suite-integration.md#account-admission--confirm-action-with-password)
- **Source:** [main.ts](../../src/adapters/main.ts)
- **Coverage:** [adapters.spec.ts](../../tests/adapters.spec.ts)

## Acceptance criteria

- Enable the post-commit hook in the host, dynamically import the service inside it, and call `fromAccountKitLifecycle(event, extras?)` or `fromAdmissionNotification(event, extras?)`. Both forward the notification's operation ID; admission decision notifications also use `decidedAt` and map rejection to `denied`.
- Await `auditLog.record(mappedEvent)` independently of the already committed change. The sessions-revoked lifecycle mapper shares the operation key with the corresponding transaction-hook mapper when both carry the same operation ID.
- A mapping or recording failure reaches the host callback. The host owns post-commit error handling and any retry.

## User flow

```mermaid
flowchart TD
    A["Wire the lifecycle or admission notification hook"] --> B["Receive a notification after the domain commit"]
    B --> C["Map the notification and record it independently"]
    C --> D{"Recording completes?"}
    D -->|Yes| E["Audit entry is stored or the operation key already exists"]
    D -->|No| F["Handle or retry the audit failure independently"]
```

## Code flow

Persistence follows [Record an explicit event](../recording/US-REC-01-record-an-explicit-event.md#code-flow).

```mermaid
flowchart TD
    A{"Host post-commit callback"} -->|Lifecycle| B["fromAccountKitLifecycle(event, extras?)"]
    A -->|Admission| C["fromAdmissionNotification(event, extras?)"]
    B --> D["applyExtras returns AuditEventInput"]
    C --> D
    D --> E["Host calls AuditLog.record(event)"]
    E -->|Success| F["Return recorded or duplicate result to callback"]
    E -->|Failure| G["Reject callback recording call; domain commit already happened"]
```

**Code references:** [main.ts](../../src/adapters/main.ts), [types.ts](../../src/types.ts), [audit_log.ts](../../src/audit_log.ts).
