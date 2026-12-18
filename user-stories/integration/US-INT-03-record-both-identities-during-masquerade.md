# US-INT-03 — Record both identities during masquerade

As a host application developer, I want to record both identities during masquerade so that history distinguishes the initiating account and impersonated account.

- **Status:** Current
- **Access:** Host developer with a base event and Masquerade audit fields
- **Entry:** `withMasqueradeContext(event, fields)` or mapper `extras.masquerade`
- **Documentation:** [Guide](../../docs/guide/suite-integration.md#access-control--masquerade)
- **Source:** [main.ts](../../src/adapters/main.ts)
- **Coverage:** [adapters.spec.ts](../../tests/adapters.spec.ts)

## Acceptance criteria

- The host obtains `fields` from its request context. The mapper uses `actorId` and `actorIncarnation`, preserves explicit `operator` kind and otherwise emits `user`. If `isMasquerading` is false, it clears the effective actor. Otherwise it maps `effectiveId`, `effectiveIncarnation`, `modeId` and `access` (`view` or `edit`).
- With mapper extras, masquerade enrichment runs after any `extras.actor` override. The host owns access and chooses the transaction when calling `record`.

## User flow

```mermaid
flowchart TD
    A["Obtain the initiating identity from the request"] --> B{"Masquerade active?"}
    B -->|Yes| C["Attach the impersonated identity and mode"]
    B -->|No| D["Continue with the initiating identity only"]
    C --> E["Submit the event for recording"]
    D --> E
    E -->|Rejected| F["Correct the identity data or handle the write failure"]
    E -->|Accepted| G["Use the recording result"]
```

## Code flow

Persistence follows [Record an explicit event](../recording/US-REC-01-record-an-explicit-event.md#code-flow).

```mermaid
flowchart TD
    A["Host calls withMasqueradeContext directly or through applyExtras"] --> B{"fields.isMasquerading?"}
    B -->|Yes| C["Return actor plus effectiveActor with mode and access"]
    B -->|No| D["Return actor and null effectiveActor"]
    C --> E["Host calls AuditLog.record"]
    D --> E
    E --> F["prepareAuditEvent validates identities before persistence"]
```

**Code references:** [main.ts](../../src/adapters/main.ts), [types.ts](../../src/types.ts), [event_validation.ts](../../src/event_validation.ts), [audit_log.ts](../../src/audit_log.ts).
