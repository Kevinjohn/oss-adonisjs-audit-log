/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { ListLoader } from '@adonisjs/core/ace'
import { IgnitorFactory } from '@adonisjs/core/factories'
import { BaseSchema } from '@adonisjs/lucid/schema'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import AuditLogPrune from '../commands/audit_log_prune.ts'
import { AUDIT_EVENTS_TABLE, createAuditEventsTableV1, defineConfig } from '../index.ts'

test.group('audit-log:prune command', () => {
  test('deletes expired rows in batches with human and JSON output modes', async ({ assert }) => {
    const fixed = DateTime.fromISO('2026-12-11T12:00:00.000Z', { zone: 'utc' })
    const appRoot = new URL('../', import.meta.url)
    const ignitor = new IgnitorFactory()
      .withCoreProviders()
      .withCoreConfig()
      .merge({
        rcFileContents: {
          providers: [
            () => import('@adonisjs/lucid/database_provider'),
            () => import('../providers/audit_log_provider.ts'),
          ],
          commands: [async () => new ListLoader([AuditLogPrune])],
        },
        config: {
          database: {
            connection: 'primary',
            connections: {
              primary: {
                client: 'better-sqlite3',
                connection: { filename: ':memory:' },
                useNullAsDefault: true,
              },
            },
          },
          audit_log: defineConfig({ defaultRetentionDays: 30, clock: () => fixed }),
        },
      })
      .create(appRoot, { importer: (specifier) => import(specifier) })

    const app = ignitor.createApp('console')
    await app.init()
    await app.boot()

    try {
      const auditLog = await app.container.make('audit_log.manager')
      const db = await app.container.make('lucid.db')
      const conn = db.connection('primary')

      class CliMigration extends BaseSchema {
        async up() {
          createAuditEventsTableV1(this.schema, {
            tableName: AUDIT_EVENTS_TABLE,
            dialect: conn.dialect.name,
          })
        }
      }
      await new CliMigration(conn, 'cli_migration').execUp()

      await auditLog.recordMany([
        {
          action: 'app.ancient',
          outcome: 'succeeded',
          source: 'app',
          actor: { kind: 'system' },
          recordedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          action: 'app.ancient_two',
          outcome: 'succeeded',
          source: 'app',
          actor: { kind: 'system' },
          recordedAt: '2026-01-02T00:00:00.000Z',
        },
        {
          action: 'app.fresh',
          outcome: 'succeeded',
          source: 'app',
          actor: { kind: 'system' },
          recordedAt: '2026-12-10T00:00:00.000Z',
        },
      ])

      const ace = await app.container.make('ace')
      ace.ui.switchMode('raw')
      const humanCmd = await ace.exec('audit-log:prune', [
        '--older-than-days=30',
        '--batch-size=1',
        '--max-batches=1',
      ])
      assert.notEqual(humanCmd.exitCode, 1)

      const jsonCmd = await ace.exec('audit-log:prune', [
        '--older-than-days=30',
        '--no-receipt',
        '--json',
      ])
      assert.notEqual(jsonCmd.exitCode, 1)

      const afterPrune = await auditLog.list()
      assert.deepEqual(
        afterPrune.items.map((item) => item.action),
        ['audit_log.pruned', 'app.fresh']
      )
    } finally {
      await app.terminate()
    }
  })
})
