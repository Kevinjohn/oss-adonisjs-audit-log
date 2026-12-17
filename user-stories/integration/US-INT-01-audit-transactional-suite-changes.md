# US-INT-01 — Audit transactional suite changes

As a host application developer, I want to audit transactional suite changes so that the audit event participates in the same commit as the change.

- **Status:** Current
- **Access:** Host developer with an opt-in hook or caller and the corresponding suite payload
- **Entry:** Account Kit transaction hooks and Access Control membership hook
- **Documentation:** [Guide](../../docs/guide/suite-integration.md#account-kit)
- **Source:** [main.ts](../../src/adapters/main.ts)
- **Coverage:** [adapters.spec.ts](../../tests/adapters.spec.ts)

## Acceptance criteria

- Configure Account Kit `onCredentialsChangedTransaction(user, context, trx)` or `onSessionsRevokedTransaction(user, context, trx)` and pass their inputs to the corresponding mapper. The adapters forward `context.operationId` for retries.
- Configure Access Control `onMembershipChanged(change, trx)` and call `fromAccessControlChange(change, extras?)`. The mapper takes scope from `change.scopeId`, defaults `scopeType` to `team` and supplies no operation key.
- Dynamically import the service inside config callbacks. Await `record(mappedEvent, { client: trx })`. Mapping alone writes nothing. The owner of the enclosing transaction controls commit and rollback.

## User flow

```mermaid
flowchart TD
    A["Wire the selected transaction hook"] --> B["Trigger a credential, session or membership change"]
    B --> C["Map the callback details and await recording in its transaction"]
    C --> D{"Enclosing transaction commits?"}
    D -->|Yes| E["Change and audit entry are durable; Account Kit retries with the same operation key can reuse the row"]
    D -->|No| F["Transaction rolls back; resolve the failure before retrying"]
```

## Code flow

Persistence follows [Record an explicit event](../recording/US-REC-01-record-an-explicit-event.md#code-flow).

```mermaid
flowchart TD
    A{"Host callback with trx"} -->|Credentials| B["fromAccountKitCredentialChange(user, context, extras?)"]
    A -->|Sessions| C["fromAccountKitSessionsRevoked(user, context, extras?)"]
    A -->|Membership| D["fromAccessControlChange(change, extras?)"]
    B --> E["applyExtras returns AuditEventInput"]
    C --> E
    D --> E
    E --> F["Host calls AuditLog.record(event, { client: trx })"]
    F -->|Reject| G["Error reaches host transaction callback"]
    F -->|Recorded or duplicate| H["Host transaction owner commits or rolls back"]
```

**Code references:** [main.ts](../../src/adapters/main.ts), [types.ts](../../src/types.ts), [audit_log.ts](../../src/audit_log.ts).
