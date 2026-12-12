# Security & Redaction

Audit logs outlive user sessions and are frequently read by support operators, incident responders, and compliance exports. `@kevinjohn/adonisjs-audit-log` enforces fail-closed metadata hygiene synchronously **before** any SQL statement runs.

## Built-in Sensitive Key Redaction

Every object key inside `metadata` — including nested objects and objects inside arrays — is normalised by lowercasing and stripping `-`, `_`, and whitespace before matching against `DEFAULT_REDACTED_KEYS` and your configured `redactKeys`:

- `password`, `passwd`, `passphrase`
- `secret`, `token`, `proof`, `csrf`
- `cookie`, `authorization`
- `apikey` / `api_key` (also matches `api-key`, `x-api-key`)
- `privatekey` / `private_key` (also matches `private-key`)
- `credential`
- `recoverycode` / `recovery_code` (also matches `recovery-code`)
- `sessionid` / `session_id` (also matches `session-id`)

Matched values are replaced with `'[REDACTED]'` regardless of their original type.

## Custom Redaction

Use `redactKeys` in `config/audit_log.ts` for domain-specific sensitive fields, and `redact` when you need value-level transforms (for example hashing or masking):

```ts
import { defineConfig } from '@kevinjohn/adonisjs-audit-log'

export default defineConfig({
  redactKeys: ['nationalInsurance', 'taxId', 'iban'],
  redact: (metadata) => {
    if (typeof metadata.ip === 'string') {
      return { ...metadata, ip: metadata.ip.replace(/\.\d+$/, '.0') }
    }
    return metadata
  },
})
```

The return value of `redact` is re-validated and re-scrubbed through the built-in rules, so a custom callback can never accidentally reintroduce a sensitive key, circular reference, non-plain class instance, or prototype key.

## Structural & Size Bounds

Before any SQL executes:

- Only plain JSON values (`string`, finite `number`, `boolean`, `null`, plain objects, arrays) are accepted. `Date`, `Error`, `Map`, `Set`, functions, `NaN`, `Infinity`, and class instances throw `E_AUDIT_INVALID_EVENT`.
- Own keys named `__proto__`, `constructor`, or `prototype` are rejected.
- Nesting depth is bounded by `maxMetadataDepth` (default `5`, allowed `1..10`).
- Serialized UTF-8 byte length is bounded by `maxMetadataBytes` (default `16_384`, allowed `256..65_536`); overshoots throw `E_AUDIT_METADATA_TOO_LARGE` exposing `actualBytes` and `maxBytes`.

Because all checks execute synchronously before SQL, invalid inputs never send a failing statement into an open PostgreSQL transaction (`25P02`).

## PII & GDPR Guidance

- **Store opaque identifiers, not mutable personal data.** Put `user.id` in `actor.id` or `subject.id` rather than storing email addresses, full names, or street addresses inside `metadata`.
- **Keep `audit_events` free of foreign keys.** Deleting a user account removes their PII from `users` while preserving the forensic trail (`actor_id` remains an opaque historical key) without requiring destructive rewrites of the audit table.
- **Use `audit-log:prune` for retention windows.** Align `defaultRetentionDays` with your documented data retention policy.
