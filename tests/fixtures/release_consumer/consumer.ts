import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { IgnitorFactory } from '@adonisjs/core/factories'
import { BaseSchema } from '@adonisjs/lucid/schema'
import {
  AUDIT_EVENTS_TABLE,
  AuditLog,
  createAuditEventsTableV1,
  defineConfig,
  errors,
} from '@kevinjohn/adonisjs-audit-log'
import {
  fromAccessControlChange,
  fromAccountKitCredentialChange,
  withMasqueradeContext,
} from '@kevinjohn/adonisjs-audit-log/adapters'
import { AuditLogFakes } from '@kevinjohn/adonisjs-audit-log/testing'
import type { AuditEventRecord } from '@kevinjohn/adonisjs-audit-log/types'

const packageName = '@kevinjohn/adonisjs-audit-log'
const appRoot = new URL('./', import.meta.url)

// Verify public exports and confirm private paths and @adonisjs/assembler are unavailable at runtime.
const manifest = JSON.parse(
  await readFile(new URL(`node_modules/${packageName}/package.json`, appRoot), 'utf8')
) as { exports: Record<string, string> }
for (const subpath of Object.keys(manifest.exports)) {
  if (subpath === './services/main') continue
  await import(subpath === '.' ? packageName : `${packageName}/${subpath.slice(2)}`)
}
await assert.rejects(import(`${packageName}/build/index.js`), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
})
assert.throws(() => import.meta.resolve('@adonisjs/assembler'), {
  code: 'ERR_MODULE_NOT_FOUND',
})

const database = process.env.DB_CLIENT
assert.ok(
  database === 'pg' || database === 'better-sqlite3',
  'DB_CLIENT must be pg or better-sqlite3'
)
const isPostgres = database === 'pg'
const schema = process.env.DB_SCHEMA ?? ''
if (isPostgres) {
  assert.ok(/^audit_consumer_[a-f0-9]{32}$/.test(schema), 'DB_SCHEMA is required on pg')
}

const ignitor = new IgnitorFactory()
  .withCoreProviders()
  .withCoreConfig()
  .merge({
    rcFileContents: {
      providers: [
        () => import('@adonisjs/lucid/database_provider'),
        () => import('@kevinjohn/adonisjs-audit-log/audit_log_provider'),
      ],
    },
    config: {
      database: {
        connection: 'primary',
        connections: {
          primary: isPostgres
            ? {
                client: 'pg',
                connection: {
                  host: process.env.DB_HOST,
                  port: Number(process.env.DB_PORT),
                  user: process.env.DB_USER,
                  password: process.env.DB_PASSWORD,
                  database: process.env.DB_DATABASE,
                },
                searchPath: [schema],
              }
            : {
                client: 'better-sqlite3',
                connection: { filename: ':memory:' },
                useNullAsDefault: true,
              },
        },
      },
      audit_log: defineConfig({ defaultRetentionDays: 30 }),
    },
  })
  .create(appRoot, { importer: (specifier) => import(specifier) })

const app = ignitor.createApp('console')
await app.init()
await app.boot()

try {
  const db = await app.container.make('lucid.db')
  const conn = db.connection('primary')
  const auditLog = await app.container.make(AuditLog)
  const serviceModule = await import('@kevinjohn/adonisjs-audit-log/services/main')
  assert.strictEqual(serviceModule.default, auditLog)

  if (isPostgres) {
    const version = await conn.rawQuery('SHOW server_version_num')
    const major = Math.floor(Number(version.rows[0].server_version_num) / 10_000)
    assert.equal(major, 16, `Expected PostgreSQL 16; found ${major}`)
  }

  class ConsumerMigration extends BaseSchema {
    async up() {
      createAuditEventsTableV1(this.schema, {
        tableName: AUDIT_EVENTS_TABLE,
        dialect: conn.dialect.name,
      })
    }
  }
  await new ConsumerMigration(conn, 'consumer_audit_migration').execUp()

  const baseEvent = fromAccountKitCredentialChange(
    { id: 10 },
    { operation: 'password_change', operationId: 'op-consumer-1', userId: 10 }
  )
  const enriched = withMasqueradeContext(baseEvent, {
    actorId: 'op-1',
    actorIncarnation: 'op-inc',
    effectiveId: 10,
    effectiveIncarnation: 'u-inc',
    isMasquerading: true,
    modeId: 'm-1',
    access: 'edit',
  })

  await db.transaction(async (trx) => {
    const first = await auditLog.record(enriched, { client: trx })
    assert.equal(first.kind, 'recorded')
    const dup = await auditLog.record(enriched, { client: trx })
    assert.deepEqual(dup, { kind: 'duplicate', id: null })
    const second = await auditLog.record(
      fromAccessControlChange({
        type: 'membership.role_changed',
        scopeId: 'team-1',
        actorId: 'op-1',
        userId: 10,
        from: 'member',
        to: 'admin',
      }),
      { client: trx }
    )
    assert.equal(second.kind, 'recorded')
  })

  const page = await auditLog.list({ limit: 10 })
  const items: AuditEventRecord[] = page.items
  assert.equal(items.length, 2)
  assert.equal(items[1]?.effectiveActor?.id, '10')

  const ascPage = await auditLog.list({ order: 'asc', limit: 10 })
  assert.equal(ascPage.items.length, 2)
  assert.equal(ascPage.items[0]?.effectiveActor?.id, '10')

  const streamed: AuditEventRecord[] = []
  for await (const event of auditLog.iterate({ order: 'asc', batchSize: 1 })) {
    streamed.push(event)
  }
  assert.deepEqual(
    streamed.map((entry) => entry.id),
    ascPage.items.map((entry) => entry.id)
  )

  await assert.rejects(
    () =>
      auditLog.record({
        action: 'INVALID',
        outcome: 'succeeded',
        source: 'app',
        actor: { kind: 'system' },
      }),
    errors.E_AUDIT_INVALID_EVENT
  )

  using fake = AuditLogFakes.install(auditLog)
  await auditLog.record({
    action: 'app.fake_check',
    outcome: 'succeeded',
    source: 'app',
    actor: { kind: 'system' },
  })
  fake.assertRecorded('app.fake_check')
  fake.assertNotRecorded('app.other')

  console.log(`Packed consumer passed (${database})`)
} finally {
  await app.terminate()
}
