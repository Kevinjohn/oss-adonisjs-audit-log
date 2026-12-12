/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { randomUUID } from 'node:crypto'
import { IgnitorFactory } from '@adonisjs/core/factories'
import type { Database } from '@adonisjs/lucid/database'
import { BaseSchema } from '@adonisjs/lucid/schema'
import { AuditLog } from '../../src/audit_log.ts'
import { AUDIT_EVENTS_TABLE, defineConfig } from '../../src/define_config.ts'
import { createAuditEventsTableV1 } from '../../src/schema.ts'
import type { AuditLogConfigInput } from '../../src/types.ts'

/** Active test database fixture wrapping an AdonisJS application, Lucid, and `AuditLog`. */
export interface TestAuditFixture {
  readonly db: Database
  readonly auditLog: AuditLog
  readonly isPostgres: boolean
  readonly tableName: string
  close(): Promise<void>
}

/** Whether the current test run targets PostgreSQL (`DB_CLIENT=pg`). */
export function isPostgresTestRun(): boolean {
  return process.env.DB_CLIENT === 'pg'
}

/**
 * Boot a minimal AdonisJS application with Lucid (SQLite in-memory or isolated PostgreSQL 16
 * schema), apply `createAuditEventsTableV1`, and return an attached `AuditLog` instance.
 */
export async function makeTestAuditFixture(
  configInput: AuditLogConfigInput = {}
): Promise<TestAuditFixture> {
  const isPostgres = isPostgresTestRun()
  const schema = `audit_test_${randomUUID().replaceAll('-', '')}`
  const config = defineConfig(configInput)
  const appRoot = new URL('../../', import.meta.url)

  const ignitor = new IgnitorFactory()
    .withCoreProviders()
    .withCoreConfig()
    .merge({
      rcFileContents: {
        providers: [() => import('@adonisjs/lucid/database_provider')],
      },
      config: {
        database: {
          connection: 'primary',
          connections: {
            primary: isPostgres
              ? {
                  client: 'pg',
                  connection: {
                    host: process.env.DB_HOST ?? '127.0.0.1',
                    port: Number(process.env.DB_PORT ?? '55437'),
                    user: process.env.DB_USER ?? 'package_test',
                    password: process.env.DB_PASSWORD ?? 'package_test',
                    database: process.env.DB_DATABASE ?? 'package_test',
                  },
                  searchPath: [schema],
                  pool: { min: 0, max: 4 },
                }
              : {
                  client: 'better-sqlite3',
                  connection: { filename: ':memory:' },
                  useNullAsDefault: true,
                },
          },
        },
      },
    })
    .create(appRoot, { importer: (specifier) => import(specifier) })

  const app = ignitor.createApp('console')
  await app.init()
  await app.boot()

  const db = await app.container.make('lucid.db')
  const connection = db.connection('primary')

  if (isPostgres && schema) {
    await connection.rawQuery(`CREATE SCHEMA "${schema}"`)
  }

  class TestAuditMigration extends BaseSchema {
    async up() {
      createAuditEventsTableV1(this.schema, {
        tableName: config.tableName,
        dialect: connection.dialect.name,
      })
    }

    async down() {
      this.schema.dropTable(config.tableName)
    }
  }

  await new TestAuditMigration(connection, 'test_audit_migration').execUp()

  const auditLog = new AuditLog(config, db)

  return {
    db,
    auditLog,
    isPostgres,
    tableName: config.tableName ?? AUDIT_EVENTS_TABLE,
    async close() {
      try {
        if (isPostgres && schema) {
          await connection.rawQuery(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
        }
      } finally {
        await app.terminate()
      }
    },
  }
}
