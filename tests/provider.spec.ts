/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { InvalidArgumentsException, RuntimeException } from '@adonisjs/core/exceptions'
import { IgnitorFactory } from '@adonisjs/core/factories'
import { test } from '@japa/runner'
import { AuditLog, defineConfig } from '../index.ts'

test.group('AuditLogProvider (PKG-41)', () => {
  test('boots provider, resolves singleton bindings, and detaches cleanly on shutdown', async ({
    assert,
  }) => {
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
          audit_log: defineConfig({ defaultRetentionDays: 30 }),
        },
      })
      .create(appRoot, { importer: (specifier) => import(specifier) })

    const app = ignitor.createApp('console')
    await app.init()
    await app.boot()

    let singleton: AuditLog
    try {
      const byName = await app.container.make('audit_log.manager')
      const byClass = await app.container.make(AuditLog)
      const serviceModule = await import('../services/main.ts')
      assert.strictEqual(byName, byClass)
      assert.strictEqual(serviceModule.default, byName)
      assert.instanceOf(byName, AuditLog)
      assert.equal(byName.config.defaultRetentionDays, 30)
      singleton = byName
    } finally {
      await app.terminate()
    }

    await assert.rejects(() => singleton.list(), RuntimeException)
  })

  test('fails boot cleanly when config/audit_log.ts is missing or invalid', async ({ assert }) => {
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
          audit_log: { tableName: 'not_from_define_config' },
        },
      })
      .create(appRoot, { importer: (specifier) => import(specifier) })

    const app = ignitor.createApp('console')
    await app.init()
    try {
      await assert.rejects(() => app.boot(), InvalidArgumentsException)
    } finally {
      await app.terminate()
    }
  })
})
