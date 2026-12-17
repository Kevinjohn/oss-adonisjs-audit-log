# US-SET-01 — Install the audit log

As a deployment operator, I want to install the audit log so that the host can boot the service and store audit events.

- **Status:** Operator
- **Access:** Operator with an AdonisJS 7 and Lucid host, filesystem access and migration privileges
- **Entry:** `pnpm add`, `node ace configure @kevinjohn/adonisjs-audit-log` and `node ace migration:run`
- **Documentation:** [Guide](../../docs/guide/getting-started.md#installation)
- **Source:** [configure.ts](../../configure.ts)
- **Coverage:** [configure.spec.ts](../../tests/configure.spec.ts)

## Acceptance criteria

- Configure takes the package name with no package-specific prompts or flags. It publishes `config/audit_log.ts` when absent, preserves an existing config on a normal rerun, skips migration generation when a filename already ends in `_create_audit_events_table.ts`, and registers the provider and commands without duplicate entries.
- Run the Lucid migration on the connection the manager will use. The generated migration creates `audit_events` and its indexes. Its `down()` drops the table and audit history.
- Configure can fail after earlier writes. Correct the cause and inspect generated files before retrying. A boot error can signal a missing binding or missing/invalid config. Successful boot does not verify that the table exists.

## User flow

```mermaid
flowchart TD
    A["Install package and run configure"] --> B{"Configuration succeeds?"}
    B -->|No| C["Inspect generated files and correct the error"]
    C --> A
    B -->|Yes| D["Run the audit migration and boot the host"]
    D --> E{"Ready to use?"}
    E -->|Yes| F["Resolve the service in the host"]
    E -->|No| G["Correct migration, configuration or Lucid setup"]
    G --> D
```

## Code flow

```mermaid
flowchart TD
    A["configure: makeUsingStub creates config or skips existing file"] --> B{"hasExistingAuditMigration?"}
    B -->|No| C["makeUsingStub for timestamped migration"]
    B -->|Yes| D["updateRcFile adds provider and commands"]
    C --> D
    A -.-> E["Configure propagates filesystem or codemod errors"]
    C -.-> E
    D -.-> E
    D --> F["Host runs Lucid migration: up calls createAuditEventsTableV1"]
    F -->|Error| G["Lucid reports migration failure"]
    F --> H["Host boot: AuditLogProvider.register then boot"]
    H --> I{"audit_log.manager resolves branded config and lucid.db?"}
    I -->|No| J["Boot rejects"]
    I -->|Yes| K["AuditLog singleton exposed by services/main after app.booted"]
    K --> L["AuditLogProvider.shutdown detaches manager"]
```

**Code references:** [configure.ts](../../configure.ts), [audit_log.stub](../../stubs/config/audit_log.stub), [create_audit_events_table.stub](../../stubs/make/migration/create_audit_events_table.stub), [schema.ts](../../src/schema.ts), [audit_log_provider.ts](../../providers/audit_log_provider.ts), [main.ts](../../services/main.ts).
