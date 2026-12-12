# Suite Integration

`@kevinjohn/adonisjs-audit-log/adapters` exports pure structural mappers with zero runtime dependency on sibling packages, so updating `account-kit`, `access-control`, or `masquerade` never forces a coordinated release of `audit-log`.

## Account Kit

```ts
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import {
  fromAccountKitCredentialChange,
  fromAccountKitLifecycle,
  fromAccountKitSessionsRevoked,
} from '@kevinjohn/adonisjs-audit-log/adapters'

export default defineConfig({
  onCredentialsChangedTransaction: async (user, context, trx) => {
    await auditLog.record(fromAccountKitCredentialChange(user, context), { client: trx })
  },
  onSessionsRevokedTransaction: async (user, context, trx) => {
    await auditLog.record(fromAccountKitSessionsRevoked(user, context), { client: trx })
  },
  onLifecycleNotification: async (event) => {
    await auditLog.record(fromAccountKitLifecycle(event))
  },
})
```

Because `onCredentialsChangedTransaction` and `onSessionsRevokedTransaction` may be retried on SQLite, the adapters forward `context.operationId`. Duplicate `(source, operation_id, action)` inserts resolve idempotently to `{ kind: 'duplicate', id: null }` via `ON CONFLICT DO NOTHING`.

## Access Control & Masquerade

```ts
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import {
  fromAccessControlChange,
  withMasqueradeContext,
} from '@kevinjohn/adonisjs-audit-log/adapters'
import { masqueradeAudit } from '@kevinjohn/adonisjs-masquerade/http'

// Inside config/access_control.ts:
onMembershipChanged: async (change, trx) => {
  await auditLog.record(fromAccessControlChange(change), { client: trx })
}

// Inside any HTTP controller action:
const fields = await masqueradeAudit.fields(ctx)
await auditLog.record(withMasqueradeContext(baseEvent, fields), { client: trx })
```

## Account Admission & Confirm Action with Password

```ts
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'
import {
  fromAdmissionNotification,
  fromPasswordConfirmation,
} from '@kevinjohn/adonisjs-audit-log/adapters'

// Inside config/account_admission.ts:
onEvent: async (event) => {
  await auditLog.record(fromAdmissionNotification(event))
}

// Around password confirmation operations:
await auditLog.record(
  fromPasswordConfirmation({
    step: 'spent',
    userId: user.id,
    operation: 'transfer-ownership',
    scope: team.id,
  }),
  { client: trx }
)
```

`fromAccountKitSessionsRevoked` and `fromAccountKitLifecycle` emit the same `(source: 'account-kit', operationId, action: 'account.sessions.revoked')` identity key, so wiring both `onSessionsRevokedTransaction` and `onLifecycleNotification` deduplicates automatically.
