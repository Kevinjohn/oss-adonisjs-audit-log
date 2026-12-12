/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { readdir, readFile, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ListLoader } from '@adonisjs/core/ace'
import Configure from '@adonisjs/core/commands/configure'
import { IgnitorFactory } from '@adonisjs/core/factories'
import { test } from '@japa/runner'

const repoNodeModules = fileURLToPath(new URL('../node_modules', import.meta.url))

test.group('configure hook (PKG-40)', () => {
  test('publishes config, migration, provider, and commands, and is idempotent on second run', async ({
    assert,
    fs,
  }) => {
    await fs.create(
      'adonisrc.ts',
      `import { defineConfig } from '@adonisjs/core/app'\nexport default defineConfig({ providers: [], commands: [] })\n`
    )
    await fs.createJson('package.json', {
      name: 'scratch-app',
      type: 'module',
      devDependencies: { '@adonisjs/assembler': '8.6.0' },
    })
    await fs.createJson('tsconfig.json', {})
    await symlink(repoNodeModules, join(fs.basePath, 'node_modules'))

    const ignitor = new IgnitorFactory()
      .withCoreProviders()
      .withCoreConfig()
      .merge({
        rcFileContents: {
          providers: [],
          commands: [async () => new ListLoader([Configure])],
        },
      })
      .create(fs.baseUrl, { importer: (specifier) => import(specifier) })

    const packageRoot = new URL('../index.ts', import.meta.url).href
    await ignitor.ace().handle(['configure', packageRoot])
    assert.notEqual(process.exitCode, 1)

    const configContent = await readFile(join(fs.basePath, 'config/audit_log.ts'), 'utf8')
    assert.include(configContent, 'defineConfig')
    assert.include(configContent, "'audit_events'")

    const migrationsAfterFirst = await readdir(join(fs.basePath, 'database/migrations'))
    assert.equal(migrationsAfterFirst.length, 1)
    assert.isTrue(migrationsAfterFirst[0]?.endsWith('_create_audit_events_table.ts'))

    const rcAfterFirst = await readFile(join(fs.basePath, 'adonisrc.ts'), 'utf8')
    assert.include(rcAfterFirst, '@kevinjohn/adonisjs-audit-log/audit_log_provider')
    assert.include(rcAfterFirst, '@kevinjohn/adonisjs-audit-log/commands')

    // Running configure a second time must not duplicate the migration or adonisrc.ts entries.
    await ignitor.ace().handle(['configure', packageRoot])
    const migrationsAfterSecond = await readdir(join(fs.basePath, 'database/migrations'))
    assert.deepEqual(migrationsAfterSecond, migrationsAfterFirst)

    const rcAfterSecond = await readFile(join(fs.basePath, 'adonisrc.ts'), 'utf8')
    assert.equal(
      rcAfterSecond.split('@kevinjohn/adonisjs-audit-log/audit_log_provider').length - 1,
      1
    )
    assert.equal(rcAfterSecond.split('@kevinjohn/adonisjs-audit-log/commands').length - 1, 1)
  })
})
