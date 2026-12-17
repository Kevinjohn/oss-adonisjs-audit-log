# Security & Redaction

Audit logs outlive user sessions and are frequently read by support operators, incident responders, and compliance exports. `@kevinjohn/adonisjs-audit-log` enforces fail-closed metadata hygiene synchronously **before** inserting audit events.

## Built-in Sensitive Key Redaction

Object keys inside the metadata being traversed, including objects inside arrays, are normalised by lowercasing and stripping `-`, `_`, and whitespace before looking for substrings from the similarly normalised `DEFAULT_REDACTED_KEYS` and configured `redactKeys`:

- `password`, `passwd`, `passphrase`
- `secret`, `token`, `proof`, `csrf`
- `cookie`, `authorization`
- `apikey` / `api_key` (also matches `api-key`, `x-api-key`)
- `privatekey` / `private_key` (also matches `private-key`)
- `credential`
- `recoverycode` / `recovery_code` (also matches `recovery-code`)
- `sessionid` / `session_id` (also matches `session-id`)

Undefined object properties are omitted. For a sensitive key, the scrubber skips traversal of its value and replaces it with `'[REDACTED]'` regardless of its original type.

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

When metadata is supplied, `redact(metadata)` receives the already scrubbed object. Its return value must be a plain object and is checked again for both built-in and custom key patterns, cycles, unsupported values, and forbidden prototype keys. Omitting metadata skips the callback and stores `{}`.

## Structural & Size Bounds

Before inserting audit events:

- Outside scrubbed properties, only plain JSON values (`string`, finite `number`, `boolean`, `null`, plain objects, arrays) are accepted. `Date`, `Error`, `Map`, `Set`, functions, `NaN`, `Infinity`, and class instances throw `E_AUDIT_INVALID_EVENT`.
- Traversed enumerable keys named `__proto__`, `constructor`, or `prototype` are rejected.
- Nesting depth is bounded by `maxMetadataDepth` (default `5`, allowed `1..10`).
- Serialized UTF-8 byte length is bounded by `maxMetadataBytes` (default `16_384`, allowed `256..65_536`); overshoots throw `E_AUDIT_METADATA_TOO_LARGE` exposing `actualBytes` and `maxBytes`.

Invalid event metadata fails before an insert can put an open PostgreSQL transaction into the failed state (`25P02`). A prune receipt is an audit event prepared after the deletion batches.

## PII & GDPR Guidance

- **Store opaque identifiers, not mutable personal data.** Put `user.id` in `actor.id` or `subject.id` rather than storing email addresses, full names, or street addresses inside `metadata`.
- **Keep `audit_events` free of foreign keys.** Deleting a user row preserves the forensic trail (`actor_id` remains an opaque historical key) without requiring destructive rewrites of the audit table.
- **Use `audit-log:prune` for retention windows.** Align `defaultRetentionDays` with your documented data retention policy.
