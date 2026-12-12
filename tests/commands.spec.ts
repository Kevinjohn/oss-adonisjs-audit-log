/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ListLoader } from '@adonisjs/core/ace'
import { InvalidArgumentsException } from '@adonisjs/core/exceptions'
import { IgnitorFactory } from '@adonisjs/core/factories'
import { BaseSchema } from '@adonisjs/lucid/schema'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import AuditLogExport from '../commands/audit_log_export.ts'
import AuditLogPrune from '../commands/audit_log_prune.ts'
import { AUDIT_EVENTS_TABLE, createAuditEventsTableV1, defineConfig } from '../index.ts'
import type { AuditEventRecord } from '../src/types.ts'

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

test.group('audit-log:export command', () => {
  test('streams filtered NDJSON to stdout and writes NDJSON files via --output', async ({
    assert,
  }) => {
    const tempDir = await mkdtemp(join(tmpdir(), 'audit-log-export-'))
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
          commands: [async () => new ListLoader([AuditLogExport])],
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
          audit_log: defineConfig(),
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

      class ExportMigration extends BaseSchema {
        async up() {
          createAuditEventsTableV1(this.schema, {
            tableName: AUDIT_EVENTS_TABLE,
            dialect: conn.dialect.name,
          })
        }
      }
      await new ExportMigration(conn, 'export_migration').execUp()

      await auditLog.recordMany([
        {
          action: 'membership.added',
          outcome: 'succeeded',
          source: 'access-control',
          actor: { kind: 'user', id: '1' },
          scope: { type: 'team', id: 'team-1' },
          subject: { type: 'user', id: '2' },
          requestId: 'req-1',
          operationId: 'op-1',
          recordedAt: '2026-12-10T09:00:00.000Z',
        },
        {
          action: 'membership.role_changed',
          outcome: 'succeeded',
          source: 'access-control',
          actor: { kind: 'operator', id: '99' },
          effectiveActor: { id: '1', modeId: 'm-1', access: 'edit' },
          scope: { type: 'team', id: 'team-1' },
          subject: { type: 'user', id: '2' },
          requestId: 'req-2',
          operationId: 'op-2',
          recordedAt: '2026-12-10T10:00:00.000Z',
        },
        {
          action: 'origin.write.rejected',
          outcome: 'denied',
          source: 'origin-guard',
          actor: { kind: 'anonymous' },
          recordedAt: '2026-12-10T11:00:00.000Z',
        },
      ])

      const ace = await app.container.make('ace')
      ace.ui.switchMode('raw')

      // Default ascending chronological NDJSON to stdout
      const ascCmd = await ace.exec('audit-log:export', [
        '--scope-type=team',
        '--scope-id=team-1',
        '--action-prefix=membership.',
        '--batch-size=1',
      ])
      assert.notEqual(ascCmd.exitCode, 1)
      const ascRecords = ascCmd.logger
        .getLogs()
        .map((entry) => JSON.parse(entry.message) as AuditEventRecord)
      assert.deepEqual(
        ascRecords.map((item) => item.action),
        ['membership.added', 'membership.role_changed']
      )

      // Descending with --limit and --outcome
      const logsBeforeDesc = ace.ui.logger.getLogs().length
      const descCmd = await ace.exec('audit-log:export', [
        '--order=desc',
        '--outcome=denied',
        '--actor-kind=anonymous',
        '--limit=1',
      ])
      assert.notEqual(descCmd.exitCode, 1)
      const descRecords = descCmd.logger
        .getLogs()
        .slice(logsBeforeDesc)
        .map((entry) => JSON.parse(entry.message) as AuditEventRecord)
      assert.deepEqual(
        descRecords.map((item) => item.action),
        ['origin.write.rejected']
      )

      // Export to file via --output with subject & effectiveActor filters
      const outPath = join(tempDir, 'audit-export.ndjson')
      const fileCmd = await ace.exec('audit-log:export', [
        '--subject-type=user',
        '--subject-id=2',
        '--effective-actor-id=1',
        `--output=${outPath}`,
      ])
      assert.notEqual(fileCmd.exitCode, 1)
      const rawExport = await readFile(outPath, 'utf8')
      const lines = rawExport.trim().split('\n')
      assert.equal(lines.length, 1)
      const fileRecord = JSON.parse(lines[0]) as AuditEventRecord
      assert.equal(fileRecord.action, 'membership.role_changed')

      // Rejects invalid flag combinations with InvalidArgumentsException
      const invalidFlagSets = [
        ['--order=sideways'],
        ['--actor-kind=robot'],
        ['--outcome=maybe'],
        ['--scope-type=team'],
        ['--subject-id=2'],
        ['--output=   '],
      ]
      for (const flagArgs of invalidFlagSets) {
        const badCmd = await ace.exec('audit-log:export', flagArgs)
        assert.equal(badCmd.exitCode, 1)
        assert.instanceOf(badCmd.error, InvalidArgumentsException)
      }
    } finally {
      await app.terminate()
      await rm(tempDir, { recursive: true, force: true })
    }
  })
})
