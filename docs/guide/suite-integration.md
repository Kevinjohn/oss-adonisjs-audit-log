# Suite Integration

`@kevinjohn/adonisjs-audit-log/adapters` exports pure structural mappers with zero runtime dependency on sibling packages, so updating `account-kit`, `access-control`, or `masquerade` never forces a coordinated release of `audit-log`.

> [!IMPORTANT]
> **Dynamic imports inside `config/*.ts`:** AdonisJS loads `config/*.ts` during `app.init()` before service providers boot, while `@kevinjohn/adonisjs-audit-log/services/main` resolves the booted singleton via top-level `await app.booted(...)`. Always use `await import('@kevinjohn/adonisjs-audit-log/services/main')` inside async config callbacks (`config/account_kit.ts`, `config/access_control.ts`, `config/admission.ts`). Controllers and application services can use a regular top-level `import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'`.

See complete, CI-tested wiring across API, Hypermedia, Inertia React, and Inertia Vue in the [Starter Examples Audit Log cookbook](https://github.com/Kevinjohn/oss-adonisjs-starter-examples/blob/main/docs/cookbook/audit-log.md).

## Account Kit

```ts
import {
  fromAccountKitCredentialChange,
  fromAccountKitLifecycle,
  fromAccountKitSessionsRevoked,
} from '@kevinjohn/adonisjs-audit-log/adapters'

// Inside config/account_kit.ts:
export default defineConfig({
  onCredentialsChangedTransaction: async (user, context, trx) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccountKitCredentialChange(user, context), { client: trx })
  },
  onSessionsRevokedTransaction: async (user, context, trx) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccountKitSessionsRevoked(user, context), { client: trx })
  },
  onLifecycleNotification: async (event) => {
    const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
    await auditLog.record(fromAccountKitLifecycle(event))
  },
})
```

Because `onCredentialsChangedTransaction` and `onSessionsRevokedTransaction` may be retried on SQLite, the adapters forward `context.operationId`. Duplicate `(source, operation_id, action)` inserts resolve idempotently to `{ kind: 'duplicate', id: null }` via `ON CONFLICT DO NOTHING`.

## Access Control & Masquerade

```ts
import { fromAccessControlChange } from '@kevinjohn/adonisjs-audit-log/adapters'

// Inside config/access_control.ts:
onMembershipChanged: async (change, trx) => {
  const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
  await auditLog.record(fromAccessControlChange(change), { client: trx })
}
```

Inside HTTP controllers (after boot), use a normal top-level import of `auditLog`:

```ts
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import { withMasqueradeContext } from '@kevinjohn/adonisjs-audit-log/adapters'
import { masqueradeAudit } from '@kevinjohn/adonisjs-masquerade/http'

const fields = await masqueradeAudit.fields(ctx)
await auditLog.record(withMasqueradeContext(baseEvent, fields), { client: trx })
```

## Account Admission & Confirm Action with Password

```ts
import { fromAdmissionNotification } from '@kevinjohn/adonisjs-audit-log/adapters'

// Inside config/admission.ts:
onEvent: async (event) => {
  const { default: auditLog } = await import('@kevinjohn/adonisjs-audit-log/services/main')
  await auditLog.record(fromAdmissionNotification(event))
}
```

Inside an application service or controller after `confirmations.consume(...)`:

```ts
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import { fromPasswordConfirmation } from '@kevinjohn/adonisjs-audit-log/adapters'

await auditLog.record(
  fromPasswordConfirmation({
    step: 'spent',
    userId: user.id,
    operation: 'transfer-ownership',
    scope: String(team.id),
  }),
  { client: trx }
)
```

`fromAccountKitSessionsRevoked` and `fromAccountKitLifecycle` emit the same `(source: 'account-kit', operationId, action: 'account.sessions.revoked')` identity key, so wiring both `onSessionsRevokedTransaction` and `onLifecycleNotification` deduplicates automatically.

## Adapter Extras

All suite event mappers accept an optional final `extras` object. `requestId` overrides the mapped request identifier when non-null, and `metadata` shallow-merges after the mapped keys. When provided, `actor` replaces the mapped actor. `masquerade` is applied last and supplies the actual actor and optional effective actor. `scopeType` customizes the Access Control scope (default `team`) or a password confirmation scope (default `resource` when `scope` is supplied). With no extras the mapper uses its own defaults. The mapper returns an event input for the host to record.

The [adapter input types](https://github.com/Kevinjohn/oss-adonisjs-audit-log/blob/main/src/types.ts) document individual payload variants and required fields.
