# US-INT-04 — Audit password confirmation outcomes

As a host application developer, I want to audit password confirmation outcomes so that history captures proof lifecycle outcomes and stable operation context.

- **Status:** Current
- **Access:** Host developer with a password confirmation lifecycle payload
- **Entry:** `fromPasswordConfirmation(input, extras?)` in host code
- **Documentation:** [Guide](../../docs/guide/suite-integration.md#account-admission--confirm-action-with-password)
- **Source:** [main.ts](../../src/adapters/main.ts)
- **Coverage:** [adapters.spec.ts](../../tests/adapters.spec.ts)

## Acceptance criteria

- Supply `step` (`issued`, `spent`, `denied` or `expired`) and `userId`; optional `operation`, `scope`, `requestId`, and `operationId` add context. Scope defaults to type `resource` if an ID is supplied and `extras.scopeType` is omitted.
- The mapper emits `password_confirmation.<step>`; denied and expired map to `denied`, other steps to `succeeded`. It reads the stable operation field, and has no proof-token input. Extras metadata remains host-controlled and subject to normal recording redaction.
- Call `record` explicitly. The host decides whether to share a transaction and owns proof verification and the consequences of recording failure.

## User flow

```mermaid
flowchart TD
    A["Receive or construct the confirmation outcome"] --> B["Map stable operation context and user ID"]
    B --> C["Attempt to record the outcome"]
    C -->|Accepted| D["Use the recording result"]
    C -->|Rejected| E["Handle invalid context or storage failure"]
```

## Code flow

Persistence follows [Record an explicit event](../recording/US-REC-01-record-an-explicit-event.md#code-flow).

```mermaid
flowchart TD
    A["Host calls fromPasswordConfirmation(input, extras?)"] --> B{"input.step is denied or expired?"}
    B -->|Yes| C["Set outcome denied"]
    B -->|No| D["Set outcome succeeded"]
    C --> E["applyExtras returns AuditEventInput"]
    D --> E
    E --> F["Host calls AuditLog.record"]
```

**Code references:** [main.ts](../../src/adapters/main.ts), [types.ts](../../src/types.ts), [audit_log.ts](../../src/audit_log.ts).
