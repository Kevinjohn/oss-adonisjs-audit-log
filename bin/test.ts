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
      const { passed, failed, regression, skipped, todo } = runner.getSummary().aggregates
      const executed = passed + failed + regression
      if (executed === 0) {
        console.error('No tests executed: check the --files, --tests and --groups filters')
        process.exitCode = 1
      }
      if (skipped > 0 || todo > 0) {
        console.error(`Unexpected test results: ${skipped} skipped, ${todo} todo`)
        process.exitCode = 1
      }
    },
  ],
})

await run()
