/*
 * @kevinjohn/adonisjs-audit-log
 *
 * (c) 2026 Kevinjohn Gallagher
 *
 * For the full copyright and license information, please view the LICENSE.md
 * file that was distributed with this source code.
 */

import { assert } from '@japa/assert'
import { expectTypeOf } from '@japa/expect-type'
import { fileSystem } from '@japa/file-system'
import { configure, processCLIArgs, run } from '@japa/runner'

processCLIArgs(process.argv.slice(2))
configure({
  files: ['tests/**/*.spec.ts'],
  exclude: ['node_modules/**', '.git/**', 'coverage/**', 'tests/fixtures/**'],
  plugins: [assert(), expectTypeOf(), fileSystem()],
  timeout: 15_000,
  teardown: [
    (runner) => {
      // Japa exits 0 when filters select zero tests; a gate that ran nothing proved nothing.
      if (runner.getSummary().aggregates.passed === 0) {
        process.exitCode = 1
      }
    },
  ],
})

await run()
