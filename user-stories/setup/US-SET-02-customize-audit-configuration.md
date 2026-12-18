# US-SET-02 — Customize audit configuration

As a host application developer, I want to customize audit configuration so that storage, redaction and retention match the host policy.

- **Status:** Operator
- **Access:** Host developer with write access to the application configuration and matching schema
- **Entry:** `config/audit_log.ts` or `defineConfig(input)` for a standalone manager
- **Documentation:** [Guide](../../docs/guide/getting-started.md#configuration)
- **Source:** [define_config.ts](../../src/define_config.ts)
- **Coverage:** [define_config.spec.ts](../../tests/define_config.spec.ts)

## Acceptance criteria

- Use the [configuration options](../../docs/guide/getting-started.md#configuration) for defaults, callback arguments and limits. Restart the host after editing. Set a matching migration and query connection when changing storage.
- Invalid options throw before a config is returned. The provider checks the resolved config on boot. A standalone caller can construct `new AuditLog(config, database?)`; without an attached database it must supply a client for SQL operations.
- A normal configure rerun preserves an existing config via Ace stub generation and skips matching migration filenames. Changes to `tableName` or `connection` still need a matching schema.

## User flow

```mermaid
flowchart TD
    A["Edit the audit configuration"] --> B["Restart the host or construct a manager"]
    B --> C{"Configuration accepted?"}
    C -->|Yes| D["Use the manager with the matching database schema"]
    C -->|No| E["Correct invalid options or missing Lucid setup"]
    E --> A
```

## Code flow

```mermaid
flowchart TD
    A["defineConfig(input)"] --> B{"Validate and resolve options"}
    B -->|Invalid| C["InvalidArgumentsException"]
    B -->|Valid| D["Return frozen branded config"]
    D --> E["AuditLogProvider.boot resolves audit_log.manager"]
    D -->|Standalone caller| F["Construct AuditLog(config, database?)"]
    E -->|Failure| G["Config or Lucid resolver failure"]
    E -->|Resolved config and lucid.db| F
    F --> H["AuditLog.#resolveClient uses explicit client or configured Lucid connection"]
```

**Code references:** [define_config.ts](../../src/define_config.ts), [audit_log_provider.ts](../../providers/audit_log_provider.ts), [audit_log.ts](../../src/audit_log.ts), [schema.ts](../../src/schema.ts), [redaction.ts](../../src/redaction.ts).
