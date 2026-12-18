/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from '@japa/runner'

const root = process.cwd()
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as {
  name: string
  version: string
  exports: Record<string, string>
}

const expectedExports: Record<string, string> = {
  '.': './build/index.js',
  './types': './build/src/types.js',
  './audit_log_provider': './build/providers/audit_log_provider.js',
  './services/main': './build/services/main.js',
  './commands': './build/commands/main.js',
  './adapters': './build/src/adapters/main.js',
  './testing': './build/src/testing/main.js',
}

test.group('Package exports', () => {
  test('declares all seven built ESM exports', () => {
    assert.deepEqual(manifest.exports, expectedExports)
  })

  if (!process.env.TEST_BUILT_EXPORTS) return

  test('build excludes tests and tooling directories', async () => {
    const entries = await readdir(new URL('../build/', import.meta.url))
    for (const directory of ['tests', 'bin'])
      assert.ok(!entries.includes(directory), `Unexpected build/${directory}`)
  })

  test('loads built entries, declarations, stubs, commands, and packed archive', async () => {
    const archiveRoot = await mkdtemp(join(tmpdir(), 'audit-log-built-exports-'))
    try {
      for (const [subpath, target] of Object.entries(expectedExports)) {
        assert.ok(target.startsWith('./build/'), `${subpath} must target ./build/`)
        const jsFile = join(root, target)
        const dtsFile = join(root, target.replace(/\.js$/, '.d.ts'))
        const jsStat = await stat(jsFile)
        const dtsStat = await stat(dtsFile)
        assert.ok(jsStat.isFile())
        assert.ok(dtsStat.isFile())

        const specifier = subpath === '.' ? manifest.name : `${manifest.name}/${subpath.slice(2)}`
        if (subpath === './services/main') {
          await assert.rejects(import(specifier), /requires an AdonisJS application/)
        } else {
          await import(specifier)
        }
      }

      await assert.rejects(import(`${manifest.name}/src/audit_log.ts`), {
        code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
      })
      await assert.rejects(import(`${manifest.name}/build/index.js`), {
        code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
      })

      execFileSync('pnpm', ['pack', '--pack-destination', archiveRoot], { cwd: root })
      const archiveEntries = await readdir(archiveRoot)
      const archives = archiveEntries.filter((name) => name.endsWith('.tgz'))
      assert.equal(archives.length, 1)

      const entries = execFileSync('tar', ['-tzf', join(archiveRoot, archives[0])], {
        encoding: 'utf8',
      })
        .trim()
        .split('\n')
        .map((entry) => entry.replace(/^package\//, ''))
        .filter(Boolean)

      assert.ok(entries.includes('package.json'))
      assert.ok(entries.includes('README.md'))
      assert.ok(entries.includes('LICENSE.md'))
      assert.ok(entries.includes('SECURITY.md'))
      assert.ok(entries.includes('CHANGELOG.md'))
      assert.ok(entries.includes('build/index.js'))
      assert.ok(entries.includes('build/index.d.ts'))
      assert.ok(entries.includes('build/commands/main.js'))
      assert.ok(entries.includes('build/commands/commands.json'))
      const commandsManifest = JSON.parse(
        await readFile(join(root, 'build/commands/commands.json'), 'utf8')
      ) as { commands: Array<{ commandName: string }> }
      const commandNames = commandsManifest.commands.map((command) => command.commandName).sort()
      assert.deepEqual(commandNames, ['audit-log:export', 'audit-log:prune'])
      assert.ok(entries.includes('build/stubs/main.js'))
      assert.ok(entries.includes('build/stubs/config/audit_log.stub'))
      assert.ok(entries.includes('build/stubs/make/migration/create_audit_events_table.stub'))
      assert.ok(!entries.some((entry) => /^(?:src|tests|bin)\//.test(entry)))
      assert.ok(!entries.some((entry) => /^build\/(?:bin|tests)\//.test(entry)))
    } finally {
      await rm(archiveRoot, { recursive: true, force: true })
    }
  })
})
