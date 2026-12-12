# Getting Started

## Installation

```sh
pnpm add https://github.com/Kevinjohn/oss-adonisjs-audit-log/releases/download/v0.1.0/kevinjohn-adonisjs-audit-log-0.1.0.tgz
node ace configure @kevinjohn/adonisjs-audit-log
node ace migration:run
```

## Recording Events

Pass `{ client: trx }` inside a Lucid transaction so domain writes and audit rows commit or roll back together:

```ts
import db from '@adonisjs/lucid/services/db'
import auditLog from '@kevinjohn/adonisjs-audit-log/services/main'

await db.transaction(async (trx) => {
  await auditLog.record(
    {
      action: 'project.archived',
      outcome: 'succeeded',
      source: 'app',
      actor: { kind: 'user', id: user.id },
      scope: { type: 'team', id: team.id },
      subject: { type: 'project', id: project.id },
      requestId: ctx.request.id(),
      metadata: { reason: 'completed' },
    },
    { client: trx }
  )
})
```

For denied or failed attempts whose audit row must survive a rolled-back domain transaction, call `auditLog.record(...)` without `{ client }`.

## Metadata Safety

Before any SQL executes, `@kevinjohn/adonisjs-audit-log` validates that `metadata` is a plain JSON object within `maxMetadataDepth` (default `5`) and `maxMetadataBytes` (default `16_384` UTF-8 bytes), and recursively scrubs built-in sensitive key substrings (such as `password`, `token`, `secret`, `proof`, `cookie`, `authorization`, `apiKey`, `credential`, `csrf`) plus any configured `redactKeys`.
